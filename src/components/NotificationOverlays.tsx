import React from 'react';
import { BellRing, CheckCircle2, X } from 'lucide-react';
import { useAnalysisWatcher } from '../context/AnalysisWatcherContext';

interface NotificationOverlaysProps {
  isAuthenticated: boolean;
  toast: string | null;
  onDismissToast: () => void;
  onOpenSession: (sessionId: number) => void;
}

export const NotificationOverlays: React.FC<NotificationOverlaysProps> = ({
  isAuthenticated,
  toast,
  onDismissToast,
  onOpenSession,
}) => {
  const { activeNotification, dismissNotification } = useAnalysisWatcher();

  return (
    <>
      {activeNotification && isAuthenticated && (
        <div className="fixed top-4 right-4 z-50 max-w-sm w-[calc(100%-2rem)] bg-[#2A2429]/95 backdrop-blur-lg text-[#FAF6F0] rounded-2xl shadow-xl border border-white/15 p-4 flex items-start gap-3">
          <BellRing
            className={`w-5 h-5 flex-shrink-0 mt-0.5 ${
              activeNotification.success ? 'text-[#DFB883]' : 'text-rose-300'
            }`}
          />
          <button
            type="button"
            onClick={() => {
              const sid = activeNotification.sessionId;
              dismissNotification();
              if (sid) onOpenSession(sid);
            }}
            className="flex-1 text-left cursor-pointer"
          >
            <p className="text-sm font-bold">{activeNotification.title}</p>
            <p className="text-xs text-white/75 mt-0.5">{activeNotification.body}</p>
          </button>
          <button
            type="button"
            onClick={dismissNotification}
            className="text-white/50 hover:text-white cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-24 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-md w-[calc(100%-2rem)] bg-[#2A2429]/95 backdrop-blur-lg text-[#FAF6F0] text-sm px-4 py-3 rounded-2xl shadow-lg flex items-center gap-2.5 border border-white/15">
          <CheckCircle2 className="w-4 h-4 text-[#DFB883] flex-shrink-0" />
          <span className="flex-1">{toast}</span>
          <button
            type="button"
            onClick={onDismissToast}
            className="text-white/60 hover:text-white cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </>
  );
};
