import React, { useEffect, useState, useCallback } from 'react';
import { History, ChevronRight, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAnalysisWatcher } from '../../context/AnalysisWatcherContext';
import { apiService } from '../../services/apiService';
import { PracticeSessionModel } from '../../types/models';
import { formatShortDateTime } from '../../utils/constants';
import { ScoreBadge } from '../../components/ScoreBadge';

interface HistoryScreenProps {
  onOpenSession: (sessionId: number) => void;
}

export const HistoryScreen: React.FC<HistoryScreenProps> = ({ onOpenSession }) => {
  const { currentUser } = useAuth();
  const token = currentUser?.token ?? null;
  const { completedCount } = useAnalysisWatcher();

  const [sessions, setSessions] = useState<PracticeSessionModel[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const loadHistory = useCallback(async () => {
    if (!currentUser || !token) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiService.getStudentHistory(currentUser.id, token);
      setSessions(data);
    } catch (e: unknown) {
      setErrorMessage(e instanceof Error ? e.message : 'Unable to load session history');
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, token]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, completedCount]);

  const filtered = sessions.filter((s) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      s.prompt.toLowerCase().includes(q) ||
      (s.transcript ?? '').toLowerCase().includes(q) ||
      (s.analysis?.feedback ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="glass-olive rounded-[28px] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-[#6E6756] font-semibold flex items-center gap-2">
            <History className="w-3.5 h-3.5 text-[#8C4A3C]" />
            Session Archive
          </p>
          <h1 className="font-editorial text-4xl font-bold text-[#1F1E19] mt-1">
            All Speaking Sessions
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-[#6E6756] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search prompts or words..."
              className="w-full pl-10 pr-4 py-2.5 rounded-full bg-white border border-[#C9C2B2] text-[#1F1E19] placeholder:text-[#6E6756] text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#26241E]/20"
            />
          </div>
          <button
            onClick={loadHistory}
            disabled={isLoading}
            title="Refresh sessions"
            aria-label="Refresh sessions"
            className="p-2.5 rounded-full bg-[#EAE5D9] hover:bg-[#DFD9C9] border border-[#C9C2B2] text-[#1F1E19] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="glass-olive rounded-2xl p-4 text-sm font-medium text-[#8E3B2E] flex items-center justify-between">
          <span>{errorMessage}</span>
          <button
            onClick={loadHistory}
            className="px-4 py-1.5 rounded-full bg-[#26241E] text-[#F7F5EE] text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="glass-olive rounded-2xl h-24 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-olive rounded-[28px] p-10 text-center">
          <p className="font-editorial text-2xl font-bold text-[#1F1E19]">
            {searchQuery ? 'No matching sessions found' : 'No speaking sessions yet'}
          </p>
          <p className="text-sm text-[#4A483F] mt-1">
            {searchQuery
              ? 'Try clearing your search filter.'
              : 'Complete a voice practice session to build your archive.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((session) => (
            <button
              key={session.id}
              onClick={() => onOpenSession(session.id)}
              className="w-full text-left glass-olive hover:bg-[#EFECE2] rounded-[22px] p-5 flex items-center gap-4 transition-all cursor-pointer group"
            >
              <ScoreBadge
                score={session.overallScore ?? 0}
                size={56}
                showLabel={false}
                tone="olive"
              />
              <div className="flex-1 min-w-0">
                <h3 className="font-editorial text-2xl font-bold text-[#1F1E19] truncate">
                  {session.prompt || 'Free Speaking Practice'}
                </h3>
                {session.transcript && (
                  <p className="text-xs sm:text-sm text-[#4A483F] line-clamp-1 mt-1">
                    “{session.transcript}”
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-4 text-xs text-[#6E6756] mt-2 font-semibold">
                  <span>{formatShortDateTime(session.createdAt)}</span>
                  {session.analysis?.wordsPerMinute ? (
                    <span>{Math.round(session.analysis.wordsPerMinute)} WPM</span>
                  ) : null}
                  {session.analysis ? (
                    <>
                      <span>Fluency {Math.round(session.analysis.fluencyScore)}</span>
                      <span>
                        Clarity{' '}
                        {Math.round(
                          session.analysis.structuredFeedback?.clarityScore ??
                            session.analysis.pronunciationScore
                        )}
                      </span>
                      <span>Confidence {Math.round(session.analysis.confidenceScore)}</span>
                    </>
                  ) : null}
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#6E6756] group-hover:translate-x-0.5 transition-transform shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
