import { useCallback, useEffect, useRef, useState } from 'react';

const BAR_COUNT = 16;
const EMPTY_WAVEFORM = Array<number>(BAR_COUNT).fill(0.15);

export interface AudioRecorderState {
  isRecording: boolean;
  isPlaying: boolean;
  hasRecording: boolean;
  recordingDuration: number;
  audioBlob: Blob | null;
  audioUrl: string | null;
  audioFileName: string | null;
  audioLevel: number;
  waveformBars: number[];
  permissionError: string | null;
  startRecording: () => Promise<boolean>;
  stopRecording: () => Promise<void>;
  playRecording: () => Promise<void>;
  loadUploadedFile: (file: File) => Promise<boolean>;
  deleteRecording: () => void;
}

function readAudioDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    const done = (secs: number) => {
      audio.src = '';
      resolve(Number.isFinite(secs) && secs > 0 ? Math.max(1, Math.round(secs)) : 10);
    };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => done(audio.duration);
    audio.onerror = () => done(10);
    audio.src = url;
  });
}

export function useAudioRecorder(): AudioRecorderState {
  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioFileName, setAudioFileName] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [waveformBars, setWaveformBars] = useState<number[]>(EMPTY_WAVEFORM);
  const [permissionError, setPermissionError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const suppressOnStopRef = useRef(false);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    startTimeRef.current = null;
  };

  const cleanupAudioUrl = (url: string | null) => {
    if (url) URL.revokeObjectURL(url);
  };

  const stopMeter = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
    setWaveformBars(EMPTY_WAVEFORM);
  };

  const deleteRecording = useCallback(() => {
    stopTimer();
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      suppressOnStopRef.current = true;
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    mediaRecorderRef.current = null;
    chunksRef.current = [];
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    stopMeter();
    setAudioUrl((prev) => {
      cleanupAudioUrl(prev);
      return null;
    });
    setAudioBlob(null);
    setAudioFileName(null);
    setRecordingDuration(0);
    setIsRecording(false);
    setIsPlaying(false);
  }, []);

  const startRecording = useCallback(async (): Promise<boolean> => {
    setPermissionError(null);
    deleteRecording();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setPermissionError(
        'Microphone recording is not supported in this browser. You can upload an audio file instead.'
      );
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        if (suppressOnStopRef.current) {
          suppressOnStopRef.current = false;
          chunksRef.current = [];
          return;
        }
        const type = recorder.mimeType || 'audio/webm';
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(chunksRef.current, { type });
        const url = URL.createObjectURL(blob);
        setAudioUrl((prev) => {
          cleanupAudioUrl(prev);
          return url;
        });
        setAudioBlob(blob);
        setAudioFileName(`voiceiq_${Date.now()}.${ext}`);
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        stopMeter();
      };

      // Live audio level & 16-bar waveform via Web Audio API AnalyserNode
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            analyser.getByteFrequencyData(dataArray);
            const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
            setAudioLevel(Math.min(1, avg / 90));
            const step = Math.max(1, Math.floor(dataArray.length / BAR_COUNT));
            const bars = Array.from({ length: BAR_COUNT }, (_, idx) => {
              const val = dataArray[Math.min(idx * step, dataArray.length - 1)] || 0;
              return Math.max(0.15, Math.min(1, val / 170));
            });
            setWaveformBars(bars);
            rafRef.current = requestAnimationFrame(tick);
          };
          tick();
        }
      } catch {
        // Visual waveform is optional
      }

      suppressOnStopRef.current = false;
      recorder.start(250);
      setIsRecording(true);
      setRecordingDuration(0);

      startTimeRef.current = performance.now();
      timerRef.current = window.setInterval(() => {
        if (startTimeRef.current === null) return;
        const elapsed = Math.floor((performance.now() - startTimeRef.current) / 1000);
        setRecordingDuration(elapsed);
      }, 100);

      return true;
    } catch {
      stopTimer();
      setPermissionError(
        'Microphone permission was denied or unavailable. Please allow microphone access or upload an audio file below.'
      );
      setIsRecording(false);
      return false;
    }
  }, [deleteRecording]);

  const stopRecording = useCallback(async () => {
    if (startTimeRef.current !== null) {
      const finalElapsed = Math.max(
        1,
        Math.floor((performance.now() - startTimeRef.current) / 1000)
      );
      setRecordingDuration(finalElapsed);
    }
    stopTimer();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  const loadUploadedFile = useCallback(
    async (file: File): Promise<boolean> => {
      setPermissionError(null);
      deleteRecording();
      if (file.size < 1000) {
        setPermissionError('Selected audio file is empty or too short.');
        return false;
      }
      const url = URL.createObjectURL(file);
      const duration = await readAudioDuration(url);
      setAudioBlob(file);
      setAudioUrl(url);
      setAudioFileName(file.name || `upload_${Date.now()}.webm`);
      setRecordingDuration(duration);
      return true;
    },
    [deleteRecording]
  );

  const playRecording = useCallback(async () => {
    if (!audioUrl) return;
    if (!audioElRef.current) {
      const audio = new Audio(audioUrl);
      audio.onended = () => setIsPlaying(false);
      audio.onpause = () => setIsPlaying(false);
      audio.onplay = () => setIsPlaying(true);
      audioElRef.current = audio;
    }
    if (isPlaying) {
      audioElRef.current.pause();
    } else {
      await audioElRef.current.play();
    }
  }, [audioUrl, isPlaying]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (audioElRef.current) audioElRef.current.pause();
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
      stopMeter();
    };
  }, []);

  return {
    isRecording,
    isPlaying,
    hasRecording: Boolean(audioBlob && audioUrl),
    recordingDuration,
    audioBlob,
    audioUrl,
    audioFileName,
    audioLevel,
    waveformBars,
    permissionError,
    startRecording,
    stopRecording,
    playRecording,
    loadUploadedFile,
    deleteRecording,
  };
}
