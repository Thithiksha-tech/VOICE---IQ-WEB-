import asyncio
import json
import os
import re
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional

import av
import librosa
import numpy as np
import soundfile as sf
from dotenv import load_dotenv
from pydantic import BaseModel, Field

from services.gemini_client import (
    GeminiServiceError,
    generate_with_gemini,
    get_gemini_client,
)

_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(_ENV_PATH)

WHISPER_MODEL_SIZE = os.getenv("WHISPER_MODEL", "base").strip() or "base"
TARGET_SR = 16000
PAUSE_GAP_THRESHOLD_SEC = 0.6

FILLER_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("you know", re.compile(r"\byou\s+know\b", re.IGNORECASE)),
    ("uh", re.compile(r"\buh+\b", re.IGNORECASE)),
    ("um", re.compile(r"\bum+\b", re.IGNORECASE)),
    ("like", re.compile(r"\blike\b", re.IGNORECASE)),
    ("basically", re.compile(r"\bbasically\b", re.IGNORECASE)),
    ("actually", re.compile(r"\bactually\b", re.IGNORECASE)),
    ("so", re.compile(r"\bso\b", re.IGNORECASE)),
]

NO_SPEECH_MESSAGE = (
    "No speech could be detected in your recording. "
    "Please check your microphone and try speaking again."
)

_whisper_lock = threading.Lock()
_whisper_model = None


class SpeechCoachingSchema(BaseModel):
    overall_score: int = Field(..., ge=0, le=100)
    relevance_score: int = Field(..., ge=0, le=100)
    is_on_topic: bool
    relevance_note: str = Field(..., min_length=10)
    framework_adherence: str = Field(..., min_length=10)
    confidence_score: int = Field(..., ge=0, le=100)
    clarity_score: int = Field(..., ge=0, le=100)
    fluency_score: int = Field(..., ge=0, le=100)
    grammar_score: int = Field(..., ge=0, le=100)
    vocabulary_score: int = Field(..., ge=0, le=100)
    strengths: List[str] = Field(..., min_length=2, max_length=3)
    improvements: List[str] = Field(..., min_length=2, max_length=3)
    improved_version: str = Field(..., min_length=10)


def _get_whisper_model():
    global _whisper_model
    if _whisper_model is None:
        with _whisper_lock:
            if _whisper_model is None:
                from faster_whisper import WhisperModel

                _whisper_model = WhisperModel(
                    WHISPER_MODEL_SIZE,
                    device="cpu",
                    compute_type="int8",
                )
    return _whisper_model


def decode_audio_to_16k_mono(audio_file_path: str) -> tuple[np.ndarray, float]:
    """
    Decodes browser/mobile audio (.webm, .ogg, .wav, .mp4, .m4a, .mp3, .aac, .3gp)
    into a 16 kHz mono float32 waveform using PyAV (bundled FFmpeg libraries),
    with soundfile fallback for standard PCM WAV/OGG.
    """
    if not os.path.exists(audio_file_path) or os.path.getsize(audio_file_path) < 1000:
        raise ValueError(
            "Audio recording is empty or too short. Please speak clearly into the microphone."
        )

    try:
        container = av.open(audio_file_path)
        audio_stream = next((s for s in container.streams if s.type == "audio"), None)
        if audio_stream is None:
            raise ValueError("Uploaded file does not contain an audio stream.")

        resampler = av.AudioResampler(format="flt", layout="mono", rate=TARGET_SR)
        chunks: list[np.ndarray] = []
        for frame in container.decode(audio_stream):
            resampled = resampler.resample(frame)
            if not isinstance(resampled, list):
                resampled = [resampled]
            for out_frame in resampled:
                arr = out_frame.to_ndarray()
                chunks.append(arr.reshape(-1))
        for out_frame in resampler.resample(None):
            arr = out_frame.to_ndarray()
            chunks.append(arr.reshape(-1))
        container.close()

        if not chunks:
            raise ValueError(NO_SPEECH_MESSAGE)
        waveform = np.concatenate(chunks).astype(np.float32)
    except ValueError:
        raise
    except Exception:
        data, sr = sf.read(audio_file_path, dtype="float32", always_2d=True)
        mono = np.mean(data, axis=1)
        if sr != TARGET_SR:
            mono = librosa.resample(mono, orig_sr=sr, target_sr=TARGET_SR)
        waveform = mono.astype(np.float32)

    if waveform.size == 0:
        raise ValueError(NO_SPEECH_MESSAGE)

    duration_sec = float(len(waveform)) / float(TARGET_SR)
    peak = float(np.max(np.abs(waveform)))
    if peak < 0.004:
        raise ValueError(NO_SPEECH_MESSAGE)

    return waveform, duration_sec


def detect_filler_words(transcript: str) -> tuple[int, dict[str, int], list[dict[str, Any]]]:
    """Scans the verbatim transcript for exact filler counts and character positions."""
    counts: dict[str, int] = {}
    matches_out: list[dict[str, Any]] = []
    occupied_spans: list[tuple[int, int]] = []

    for label, pattern in FILLER_PATTERNS:
        for m in pattern.finditer(transcript):
            start, end = m.start(), m.end()
            if any(not (end <= s or start >= e) for s, e in occupied_spans):
                continue
            occupied_spans.append((start, end))
            counts[label] = counts.get(label, 0) + 1
            matches_out.append({"filler": label, "text": m.group(0), "start": start, "end": end})

    matches_out.sort(key=lambda item: item["start"])
    return len(matches_out), counts, matches_out


def compute_acoustic_and_fluency_metrics(
    waveform: np.ndarray,
    total_duration_sec: float,
    transcript: str,
    word_timestamps: list[tuple[str, float, float]],
) -> Dict[str, Any]:
    """
    Computes deterministic NLP + librosa acoustic confidence metrics from the
    real waveform and Faster-Whisper word timestamps.
    """
    total_words = len(transcript.split())
    if total_words < 3:
        raise ValueError(NO_SPEECH_MESSAGE)

    # Pause & active speaking time from word timestamps
    pause_gaps: list[float] = []
    if len(word_timestamps) >= 2:
        for idx in range(1, len(word_timestamps)):
            gap = word_timestamps[idx][1] - word_timestamps[idx - 1][2]
            if gap > PAUSE_GAP_THRESHOLD_SEC:
                pause_gaps.append(gap)
        speech_span = max(word_timestamps[-1][2] - word_timestamps[0][1], 0.5)
    else:
        speech_span = max(total_duration_sec, 0.5)

    total_pause_sec = sum(pause_gaps)
    active_speaking_seconds = max(speech_span - total_pause_sec, sum(max(w[2] - w[1], 0.08) for w in word_timestamps), 0.5)
    wpm = round((total_words / active_speaking_seconds) * 60.0, 1)

    pause_count = len(pause_gaps)
    hesitation_ratio = round(min(1.0, total_pause_sec / max(speech_span, 0.5)), 3)

    filler_count, filler_breakdown, filler_positions = detect_filler_words(transcript)
    filler_ratio = filler_count / max(total_words, 1)

    # Acoustic RMS energy stability & YIN pitch stability via librosa
    rms = librosa.feature.rms(y=waveform, frame_length=1024, hop_length=256)[0]
    active_rms = rms[rms > (np.max(rms) * 0.1)]
    if active_rms.size >= 3 and float(np.mean(active_rms)) > 0:
        rms_cv = float(np.std(active_rms) / np.mean(active_rms))
        rms_stability = max(0.0, min(100.0, 100.0 - rms_cv * 45.0))
    else:
        rms_stability = 60.0

    try:
        f0 = librosa.yin(waveform, fmin=65, fmax=350, sr=TARGET_SR, frame_length=2048)
        voiced_f0 = f0[(f0 > 70.0) & (f0 < 340.0)]
        if voiced_f0.size >= 5 and float(np.median(voiced_f0)) > 0:
            pitch_cv = float(np.std(voiced_f0) / np.median(voiced_f0))
            pitch_stability = max(0.0, min(100.0, 100.0 - pitch_cv * 85.0))
        else:
            pitch_stability = 65.0
    except Exception:
        pitch_stability = 65.0

    # Speech rate score (optimal 120-155 WPM)
    if 120.0 <= wpm <= 155.0:
        rate_score = 100.0
    elif wpm < 120.0:
        rate_score = max(35.0, 100.0 - (120.0 - wpm) * 1.1)
    else:
        rate_score = max(40.0, 100.0 - (wpm - 155.0) * 0.9)

    filler_penalty = min(35.0, filler_ratio * 220.0)
    pause_penalty = min(30.0, hesitation_ratio * 80.0)

    acoustic_confidence = round(
        max(
            0.0,
            min(
                100.0,
                (rms_stability * 0.30 + pitch_stability * 0.25 + rate_score * 0.45)
                - filler_penalty
                - pause_penalty,
            ),
        ),
        1,
    )

    return {
        "total_words": total_words,
        "total_duration_sec": round(total_duration_sec, 2),
        "active_speaking_seconds": round(active_speaking_seconds, 2),
        "words_per_minute": wpm,
        "filler_word_count": filler_count,
        "filler_breakdown": filler_breakdown,
        "filler_positions": filler_positions,
        "pause_count": pause_count,
        "hesitation_ratio": hesitation_ratio,
        "rms_stability": round(rms_stability, 1),
        "pitch_stability": round(pitch_stability, 1),
        "acoustic_confidence_score": acoustic_confidence,
    }


def _transcribe_and_measure(audio_file_path: str) -> tuple[str, Dict[str, Any]]:
    waveform, total_duration_sec = decode_audio_to_16k_mono(audio_file_path)
    model = _get_whisper_model()
    segments, _info = model.transcribe(
        waveform,
        language="en",
        word_timestamps=True,
        beam_size=1,
        vad_filter=False,
        initial_prompt="Um, uh, like, you know, basically, actually, so.",
    )

    word_timestamps: list[tuple[str, float, float]] = []
    segment_texts: list[str] = []
    for seg in segments:
        txt = (seg.text or "").strip()
        if txt:
            segment_texts.append(txt)
        if seg.words:
            for w in seg.words:
                token = (w.word or "").strip()
                if token:
                    word_timestamps.append((token, float(w.start), float(w.end)))

    transcript = " ".join(segment_texts).strip()
    if not transcript and word_timestamps:
        transcript = " ".join(w[0] for w in word_timestamps).strip()

    metrics = compute_acoustic_and_fluency_metrics(
        waveform=waveform,
        total_duration_sec=total_duration_sec,
        transcript=transcript,
        word_timestamps=word_timestamps,
    )
    return transcript, metrics


class SpeechAnalysisService:
    """Hybrid Faster-Whisper + Librosa Acoustic/NLP + Gemini Structured Output speech analysis."""

    def ensure_configured(self) -> None:
        get_gemini_client()

    async def analyze_recording(
        self,
        audio_file_path: str,
        prompt: str,
        audio_duration_sec: float = 0.0,
        question_context: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        1. Decodes audio and transcribes verbatim with Faster-Whisper (word_timestamps=True).
        2. Computes deterministic NLP & librosa acoustic metrics (WPM, fillers, >0.6s pauses, confidence).
        3. Evaluates strict question relevance, expected framework adherence, and tailored coaching via Gemini.
        """
        transcript, metrics = await asyncio.to_thread(_transcribe_and_measure, audio_file_path)

        ctx = question_context or {}
        q_category = str(ctx.get("category") or "Speaking Practice").strip()
        q_framework = str(ctx.get("expected_framework") or "STAR / PREP").strip()
        q_elements = ctx.get("key_elements") or []
        elements_text = (
            ", ".join(str(e) for e in q_elements)
            if isinstance(q_elements, list) and q_elements
            else "Direct answer to the prompt, clear structure, concrete evidence, and takeaway"
        )

        coaching_prompt = f"""
You are an expert executive communication and technical interview coach.
Evaluate whether the speaker directly, completely, and convincingly answered the EXACT question below,
using only the verbatim Faster-Whisper transcript and measured acoustic/NLP telemetry.

Question Asked:
"{prompt}"
Category: {q_category}
Expected Answer Framework: {q_framework}
Required Key Elements: {elements_text}

Verbatim Transcript:
"{transcript}"

Measured Acoustic & NLP Telemetry:
- Active Speaking Duration: {metrics['active_speaking_seconds']}s (Total audio: {metrics['total_duration_sec']}s)
- Words Per Minute (WPM): {metrics['words_per_minute']} (Optimal: 120-155 WPM)
- Filler Words Detected: {metrics['filler_word_count']} ({json.dumps(metrics['filler_breakdown'])})
- Hesitation Pauses (>0.6s): {metrics['pause_count']} pauses (Hesitation ratio: {metrics['hesitation_ratio']})
- Vocal Energy Stability: {metrics['rms_stability']}/100
- Pitch Stability: {metrics['pitch_stability']}/100
- Computed Acoustic Confidence Baseline: {metrics['acoustic_confidence_score']}/100

Strict Evaluation Rules:
1. Question Relevance (relevance_score 0-100 & is_on_topic bool):
   - Did the speaker actually answer the specific question asked?
   - If they delivered a generic memorized bio, talked about an unrelated topic, or gave a 1-line non-answer, set is_on_topic=false, heavily penalize relevance_score (<45) AND overall_score (<50), and explain in relevance_note exactly what part of the prompt was missed.
2. Framework Adherence (framework_adherence):
   - Explicitly assess how well their response followed "{q_framework}" and covered [{elements_text}]. Note which parts were present and which were skipped.
3. Tailored Strengths & Improvements (2-3 items each):
   - Every item MUST quote or cite exact words/sentences from the student's transcript and give advice tied specifically to THIS question—zero generic filler tips like "speak clearly" unless anchored to their exact words.
4. Improved Version:
   - Rewrite the student's actual spoken idea (using their real topic/details) into a high-scoring answer following "{q_framework}" and covering the required key elements without filler words.
"""

        def call_gemini():
            client = get_gemini_client(timeout_ms=25_000, attempts=1)
            return generate_with_gemini(
                client,
                model="gemini-3.5-flash-lite",
                fallback_models=["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-flash-lite-latest"],
                contents=coaching_prompt,
                response_schema=SpeechCoachingSchema,
                max_output_tokens=2048,
                thinking_level="low",
            )

        try:
            response = await asyncio.wait_for(asyncio.to_thread(call_gemini), timeout=30.0)
        except asyncio.TimeoutError as exc:
            raise GeminiServiceError("Gemini coaching evaluation timed out after 30 seconds.") from exc

        parsed_obj: Optional[SpeechCoachingSchema] = getattr(response, "parsed", None)
        if parsed_obj is None:
            raw_text = (response.text or "").strip()
            if not raw_text:
                raise GeminiServiceError("Gemini returned an empty coaching payload.")
            parsed_obj = SpeechCoachingSchema.model_validate_json(raw_text)

        # Enforce strict penalty if off-topic or missing core relevance
        final_overall = int(parsed_obj.overall_score)
        if not parsed_obj.is_on_topic or parsed_obj.relevance_score < 50:
            final_overall = min(final_overall, max(int(parsed_obj.relevance_score) + 15, 45))

        strengths_block = "\n".join(f"• {s.strip()}" for s in parsed_obj.strengths)
        improvements_block = "\n".join(f"• {i.strip()}" for i in parsed_obj.improvements)
        formatted_feedback = (
            f"Topic Relevance ({parsed_obj.relevance_score}%): {parsed_obj.relevance_note.strip()}\n"
            f"Framework Alignment ({q_framework}): {parsed_obj.framework_adherence.strip()}\n\n"
            f"What Went Well:\n{strengths_block}\n\n"
            f"Areas to Improve:\n{improvements_block}\n\n"
            f"Polished Sample Answer:\n{parsed_obj.improved_version.strip()}"
        )

        feedback_payload = {
            "clarity_score": parsed_obj.clarity_score,
            "relevance_score": parsed_obj.relevance_score,
            "is_on_topic": parsed_obj.is_on_topic,
            "relevance_note": parsed_obj.relevance_note.strip(),
            "framework_adherence": parsed_obj.framework_adherence.strip(),
            "expected_framework": q_framework,
            "category": q_category,
            "key_elements": q_elements if isinstance(q_elements, list) else [],
            "pause_count": metrics["pause_count"],
            "hesitation_ratio": metrics["hesitation_ratio"],
            "active_speaking_seconds": metrics["active_speaking_seconds"],
            "rms_stability": metrics["rms_stability"],
            "pitch_stability": metrics["pitch_stability"],
            "acoustic_confidence_score": metrics["acoustic_confidence_score"],
            "filler_breakdown": metrics["filler_breakdown"],
            "filler_positions": metrics["filler_positions"],
            "strengths": parsed_obj.strengths,
            "improvements": parsed_obj.improvements,
            "improved_version": parsed_obj.improved_version.strip(),
        }

        return {
            "transcript": transcript,
            "overall_score": float(final_overall),
            "fluency_score": float(parsed_obj.fluency_score),
            "pronunciation_score": float(parsed_obj.clarity_score),
            "grammar_score": float(parsed_obj.grammar_score),
            "vocabulary_score": float(parsed_obj.vocabulary_score),
            "confidence_score": float(parsed_obj.confidence_score),
            "words_per_minute": float(metrics["words_per_minute"]),
            "filler_word_count": int(metrics["filler_word_count"]),
            "feedback": formatted_feedback,
            "feedback_json": json.dumps(feedback_payload),
        }


analysis_service = SpeechAnalysisService()
