import React, { useEffect, useState, useCallback } from 'react';
import {
  ArrowLeft,
  RotateCcw,
  ChevronRight,
  AlertTriangle,
  RefreshCw,
  Award,
  Activity,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiService } from '../../services/apiService';
import {
  AdminStudentSummaryModel,
  PracticeSessionModel,
  getWeakestSkill,
} from '../../types/models';
import { formatShortDateTime } from '../../utils/constants';
import { ScoreBadge, MetricBar } from '../../components/ScoreBadge';

interface AdminStudentDetailScreenProps {
  student: AdminStudentSummaryModel;
  onBack: (changed?: boolean) => void;
  onOpenSession: (sessionId: number) => void;
  onNotify: (msg: string) => void;
}

export const AdminStudentDetailScreen: React.FC<AdminStudentDetailScreenProps> = ({
  student,
  onBack,
  onOpenSession,
  onNotify,
}) => {
  const { currentUser } = useAuth();
  const token = currentUser?.token ?? null;

  const [sessions, setSessions] = useState<PracticeSessionModel[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [showResetModal, setShowResetModal] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiService.getStudentHistory(student.id, token);
      setSessions(data);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load student sessions.');
    } finally {
      setIsLoading(false);
    }
  }, [student.id, token]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleConfirmReset = async () => {
    if (!token) return;
    setIsResetting(true);
    try {
      const message = await apiService.adminResetStudentLogin(student.id, token);
      setShowResetModal(false);
      onNotify(message || `Login reset for ${student.name}.`);
      onBack(true);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to reset student login.');
      setShowResetModal(false);
    } finally {
      setIsResetting(false);
    }
  };

  const weakest = getWeakestSkill(student);
  const skillEntries = Object.entries(student.skillAverages || {});

  return (
    <div className="min-h-screen bg-editorial-admin text-[#F7F1EB] flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#1B171D]/80 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <button
            onClick={() => onBack(false)}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#E8DDD3] hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Roster
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={loadHistory}
              disabled={isLoading}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-[#E8DDD3] cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={() => setShowResetModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#4E1E24] hover:bg-[#61272E] border border-[#E6A998]/25 text-xs font-semibold text-[#FAF3EC] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Login
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
        {/* Student Summary Card */}
        <section className="rounded-[28px] bg-[#262128]/90 border border-white/10 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                  student.activated
                    ? 'bg-[#DFB883]/20 text-[#DFB883]'
                    : 'bg-white/10 text-[#C9BEB4]'
                }`}
              >
                {student.activated ? 'Account Activated' : 'Pending First Setup'}
              </span>
              {weakest && (
                <span className="px-3 py-1 rounded-full bg-white/10 text-[#E8DDD3] text-[11px] font-semibold">
                  Focus Area: {weakest.key}
                </span>
              )}
            </div>
            <h1 className="font-editorial text-4xl sm:text-5xl font-medium text-[#FAF3EC]">
              {student.name}
            </h1>
            <p className="text-xs text-[#C9BEB4]">
              ID: {student.registerNumber || 'N/A'} • Email: {student.email || 'Unverified'}
            </p>
          </div>

          <div className="rounded-2xl bg-[#FAF3EC] text-[#221A1D] px-6 py-4 flex items-center gap-5 shrink-0">
            <ScoreBadge score={student.averageScore} size={62} showLabel={false} tone="olive" />
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#6E635D] font-semibold">
                Average Score
              </p>
              <p className="font-editorial text-2xl font-bold text-[#221A1D]">
                {student.sessionsCount} session{student.sessionsCount === 1 ? '' : 's'}
              </p>
            </div>
          </div>
        </section>

        {errorMessage && (
          <div className="rounded-2xl bg-[#4E1E24]/80 border border-[#E6A998]/30 p-4 text-xs text-[#FDE8D7]">
            {errorMessage}
          </div>
        )}

        {/* Skill Averages Card */}
        {skillEntries.length > 0 && (
          <section className="rounded-[24px] bg-[#FAF3EC] text-[#241E22] p-6 shadow-lg">
            <div className="flex items-center gap-2 mb-3">
              <Award className="w-4 h-4 text-[#8C6839]" />
              <h2 className="font-editorial text-2xl font-semibold text-[#221A1D]">
                Skill Breakdown
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-1">
              {skillEntries.map(([label, val]) => (
                <MetricBar
                  key={label}
                  title={label.charAt(0).toUpperCase() + label.slice(1)}
                  score={val}
                  icon={<Activity className="w-3.5 h-3.5" />}
                />
              ))}
            </div>
          </section>
        )}

        {/* Sessions List */}
        <section className="rounded-[28px] bg-[#262128]/90 border border-white/10 p-6 sm:p-7 space-y-4">
          <h2 className="font-editorial text-3xl font-medium text-[#FAF3EC]">
            Practice History
          </h2>

          {isLoading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-20 rounded-2xl bg-white/5 animate-pulse" />
              ))}
            </div>
          ) : sessions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-[#C9BEB4]">
              This student has not completed any speaking sessions yet.
            </div>
          ) : (
            <div className="space-y-3">
              {sessions.map((s) => (
                <button
                  key={s.id}
                  onClick={() => onOpenSession(s.id)}
                  className="w-full text-left rounded-2xl bg-[#FAF3EC] hover:bg-white text-[#241E22] p-4 flex items-center gap-4 transition-all cursor-pointer group"
                >
                  <ScoreBadge
                    score={s.overallScore ?? 0}
                    size={50}
                    showLabel={false}
                    tone="olive"
                  />
                  <div className="flex-1 min-w-0">
                    <h3 className="font-editorial text-xl font-semibold text-[#221A1D] truncate">
                      {s.prompt || 'Open Speaking Practice'}
                    </h3>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#6E635D] mt-1">
                      <span>{formatShortDateTime(s.createdAt)}</span>
                      {s.analysis?.wordsPerMinute ? (
                        <span>{Math.round(s.analysis.wordsPerMinute)} WPM</span>
                      ) : null}
                      {s.analysis ? <span>Fillers: {s.analysis.fillerWordCount}</span> : null}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#7D706A] group-hover:translate-x-0.5 transition-transform shrink-0" />
                </button>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* 2-Step Reset Login Modal */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="rounded-[28px] bg-[#262128] border border-white/15 max-w-md w-full p-6 sm:p-7 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-[#DFB883]">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="font-editorial text-3xl font-medium text-[#FAF3EC]">
                Reset Student Login?
              </h3>
            </div>
            <p className="text-xs text-[#C9BEB4] leading-relaxed">
              This clears {student.name}’s verified email and resets their password back to their
              default register number, requiring first-login setup again.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setShowResetModal(false)}
                disabled={isResetting}
                className="px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-[#E8DDD3] cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmReset}
                disabled={isResetting}
                className="px-6 py-2.5 rounded-full bg-[#4E1E24] hover:bg-[#61272E] text-[#FAF3EC] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {isResetting ? 'Resetting...' : 'Confirm Reset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
