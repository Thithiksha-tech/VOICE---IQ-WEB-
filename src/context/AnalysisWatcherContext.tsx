import React, { createContext, useContext, useRef, useState, useCallback, useEffect } from 'react';
import { apiService } from '../services/apiService';

export interface AnalysisOutcome {
  success: boolean;
  sessionId?: number;
  error?: string;
}

export interface BackgroundNotification {
  id: number;
  title: string;
  body: string;
  success: boolean;
  sessionId?: number;
}

interface TrackedJob {
  token: string;
  startedAt: number;
  notifyWhenDone: boolean;
  resolve: (outcome: AnalysisOutcome) => void;
}

interface AnalysisWatcherContextValue {
  pendingCount: number;
  completedCount: number;
  activeNotification: BackgroundNotification | null;
  dismissNotification: () => void;
  track: (jobId: number, token: string) => Promise<AnalysisOutcome>;
  cancelJob: (jobId: number) => void;
  notifyInBackground: (jobId: number) => void;
  requestNotificationPermission: () => Promise<void>;
}

const POLL_INTERVAL_MS = 1000;
const GIVE_UP_AFTER_MS = 5 * 60 * 1000;

const AnalysisWatcherContext = createContext<AnalysisWatcherContextValue | null>(null);

export const AnalysisWatcherProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const jobsRef = useRef<Map<number, TrackedJob>>(new Map());
  const timerRef = useRef<number | null>(null);
  const pollingRef = useRef(false);

  const [pendingCount, setPendingCount] = useState(0);
  const [completedCount, setCompletedCount] = useState(0);
  const [activeNotification, setActiveNotification] = useState<BackgroundNotification | null>(null);

  const stopTimerIfIdle = () => {
    if (jobsRef.current.size === 0 && timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const finishJob = useCallback((jobId: number, job: TrackedJob, outcome: AnalysisOutcome) => {
    jobsRef.current.delete(jobId);
    setPendingCount(jobsRef.current.size);
    if (outcome.success) {
      setCompletedCount((c) => c + 1);
    }
    if (job.notifyWhenDone) {
      const title = outcome.success ? 'Your speech analysis is ready' : 'Speech analysis failed';
      const body = outcome.success
        ? 'Tap to see your scores and feedback.'
        : outcome.error || 'Please try again.';
      setActiveNotification({
        id: jobId,
        title,
        body,
        success: outcome.success,
        sessionId: outcome.sessionId,
      });

      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(title, { body });
        } catch {
          // Ignore browser notification restrictions
        }
      }
    }
    job.resolve(outcome);
    stopTimerIfIdle();
  }, []);

  const poll = useCallback(async () => {
    if (pollingRef.current) return;
    pollingRef.current = true;
    try {
      const entries = Array.from(jobsRef.current.entries()) as [number, TrackedJob][];
      for (const [jobId, job] of entries) {
        let outcome: AnalysisOutcome | null = null;
        try {
          const data = await apiService.getAnalysisJob(jobId, job.token);
          if (data.status === 'done') {
            outcome = { success: true, sessionId: data.sessionId ?? undefined };
          } else if (data.status === 'failed') {
            outcome = { success: false, error: data.error ?? undefined };
          }
        } catch {
          // Network blip: keep polling until the time limit
        }

        if (!outcome && Date.now() - job.startedAt > GIVE_UP_AFTER_MS) {
          outcome = {
            success: false,
            error: 'The analysis is taking too long. Check History later or try again.',
          };
        }

        if (outcome) {
          finishJob(jobId, job, outcome);
        }
      }
    } finally {
      pollingRef.current = false;
      stopTimerIfIdle();
    }
  }, [finishJob]);

  const track = useCallback(
    (jobId: number, token: string): Promise<AnalysisOutcome> => {
      return new Promise((resolve) => {
        if (!jobsRef.current.has(jobId)) {
          jobsRef.current.set(jobId, {
            token,
            startedAt: Date.now(),
            notifyWhenDone: false,
            resolve,
          });
          setPendingCount(jobsRef.current.size);
        }
        if (timerRef.current === null) {
          timerRef.current = window.setInterval(poll, POLL_INTERVAL_MS);
        }
      });
    },
    [poll]
  );

  const notifyInBackground = useCallback((jobId: number) => {
    const job = jobsRef.current.get(jobId);
    if (job) {
      job.notifyWhenDone = true;
    }
  }, []);

  const cancelJob = useCallback((jobId: number) => {
    const job = jobsRef.current.get(jobId);
    if (!job) return;
    jobsRef.current.delete(jobId);
    setPendingCount(jobsRef.current.size);
    job.resolve({ success: false, error: 'Cancelled' });
    stopTimerIfIdle();
  }, []);

  const requestNotificationPermission = useCallback(async () => {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // Ignore
      }
    }
  }, []);

  const dismissNotification = useCallback(() => setActiveNotification(null), []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
    };
  }, []);

  return (
    <AnalysisWatcherContext.Provider
      value={{
        pendingCount,
        completedCount,
        activeNotification,
        dismissNotification,
        track,
        cancelJob,
        notifyInBackground,
        requestNotificationPermission,
      }}
    >
      {children}
    </AnalysisWatcherContext.Provider>
  );
};

export function useAnalysisWatcher(): AnalysisWatcherContextValue {
  const ctx = useContext(AnalysisWatcherContext);
  if (!ctx) throw new Error('useAnalysisWatcher must be used inside AnalysisWatcherProvider');
  return ctx;
}
