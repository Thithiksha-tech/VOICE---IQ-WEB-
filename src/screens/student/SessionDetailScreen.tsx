import React, { useEffect, useState, useCallback } from 'react';
import { ArrowLeft, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiService } from '../../services/apiService';
import { PracticeSessionModel } from '../../types/models';
import { AnalysisResultScreen } from './AnalysisResultScreen';

interface SessionDetailScreenProps {
  sessionId: number;
  onBack: () => void;
  onPracticeAnother?: () => void;
  isAdminView?: boolean;
}

export const SessionDetailScreen: React.FC<SessionDetailScreenProps> = ({
  sessionId,
  onBack,
  onPracticeAnother,
  isAdminView = false,
}) => {
  const { currentUser } = useAuth();
  const token = currentUser?.token ?? null;
  const [session, setSession] = useState<PracticeSessionModel | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadSession = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiService.getSessionDetail(sessionId, token);
      setSession(data);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load session detail.');
    } finally {
      setIsLoading(false);
    }
  }, [sessionId, token]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-editorial-rose flex flex-col items-center justify-center p-6 text-[#1F1E19]">
        <div className="w-10 h-10 border-3 border-[#26241E]/25 border-t-[#26241E] rounded-full animate-spin mb-4" />
        <p className="font-editorial text-2xl font-bold">Opening dialogue notes...</p>
      </div>
    );
  }

  if (errorMessage || !session) {
    return (
      <div className="min-h-screen bg-editorial-rose flex items-center justify-center p-6 text-[#1F1E19]">
        <div className="glass-rose rounded-[28px] max-w-md w-full p-8 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-[#8E3B2E] mx-auto" />
          <h2 className="font-editorial text-3xl font-bold">Could not open session</h2>
          <p className="text-xs sm:text-sm text-[#4A483F]">{errorMessage || 'Session not found.'}</p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              onClick={loadSession}
              className="px-5 py-2.5 rounded-full bg-[#26241E] text-[#F7F5EE] text-xs font-semibold cursor-pointer"
            >
              Retry
            </button>
            <button
              onClick={onBack}
              className="px-5 py-2.5 rounded-full bg-[#EAE5D9] border border-[#C9C2B2] text-[#1F1E19] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AnalysisResultScreen
      session={session}
      onBack={onBack}
      onPracticeAnother={onPracticeAnother}
      isAdminView={isAdminView}
    />
  );
};
