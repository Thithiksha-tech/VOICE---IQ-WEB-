import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Mic,
  History,
  TrendingUp,
  User,
  LayoutDashboard,
  ChevronRight,
  Sparkles,
  Flame,
  Target,
  Activity,
  RefreshCw,
  LogOut,
  Volume2,
  Award,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAnalysisWatcher } from '../../context/AnalysisWatcherContext';
import { apiService } from '../../services/apiService';
import { StudentDashboardModel, getLoginId } from '../../types/models';
import { formatShortDateTime } from '../../utils/constants';
import { ScoreBadge, MetricBar } from '../../components/ScoreBadge';
import { HistoryScreen } from './HistoryScreen';
import { ProgressScreen } from './ProgressScreen';
import { ProfileScreen } from './ProfileScreen';

export type StudentTab = 'dashboard' | 'history' | 'progress' | 'profile';

interface StudentDashboardScreenProps {
  activeTab: StudentTab;
  onChangeTab: (tab: StudentTab) => void;
  onStartPractice: () => void;
  onOpenSession: (sessionId: number) => void;
  onOpenChangeEmail: () => void;
  onOpenChangePassword: (loginId: string) => void;
}

export const StudentDashboardScreen: React.FC<StudentDashboardScreenProps> = ({
  activeTab,
  onChangeTab,
  onStartPractice,
  onOpenSession,
  onOpenChangeEmail,
  onOpenChangePassword,
}) => {
  const { currentUser, logout } = useAuth();
  const token = currentUser?.token ?? null;
  const { pendingCount, completedCount } = useAnalysisWatcher();

  const [dashboard, setDashboard] = useState<StudentDashboardModel | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiService.getStudentDashboard(token);
      setDashboard(data);
    } catch (e: unknown) {
      setErrorMessage(e instanceof Error ? e.message : 'Unable to load dashboard');
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (activeTab === 'dashboard') {
      loadDashboard();
    }
  }, [activeTab, completedCount, loadDashboard]);

  const skillSummary = useMemo(() => {
    const withAnalysis = (dashboard?.recentSessions ?? []).filter((s) => s.analysis !== null);
    if (withAnalysis.length === 0) {
      return { fluency: 0, clarity: 0, confidence: 0, weakest: 'Clarity' };
    }
    const avg = (fn: (s: (typeof withAnalysis)[number]) => number) =>
      withAnalysis.reduce((acc, s) => acc + fn(s), 0) / withAnalysis.length;
    const fluency = avg((s) => s.analysis?.fluencyScore ?? 0);
    const clarity = avg(
      (s) => s.analysis?.structuredFeedback?.clarityScore ?? s.analysis?.pronunciationScore ?? 0
    );
    const confidence = avg((s) => s.analysis?.confidenceScore ?? 0);
    const weakest = [
      { label: 'Fluency', val: fluency },
      { label: 'Clarity', val: clarity },
      { label: 'Confidence', val: confidence },
    ].sort((a, b) => a.val - b.val)[0].label;

    return { fluency, clarity, confidence, weakest };
  }, [dashboard]);

  const navItems: { id: StudentTab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Space', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'history', label: 'Sessions', icon: <History className="w-4 h-4" /> },
    { id: 'progress', label: 'Progress', icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'profile', label: 'Profile', icon: <User className="w-4 h-4" /> },
  ];

  const firstName = currentUser?.name?.split(' ')[0] || 'Speaker';

  return (
    <div className="min-h-screen bg-editorial-olive text-[#1F1E19] flex flex-col">
      {/* Top Bar: High-Contrast #26241E Charcoal Header */}
      <header className="sticky top-0 z-30 border-b border-[#DED9CC] bg-[#26241E] text-[#ECE8DD] shadow-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[#E6D5B8] text-[#1F1E19] flex items-center justify-center shadow-sm shrink-0">
              <Mic className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <span className="font-editorial text-2xl font-bold tracking-tight text-[#F7F5EE] block leading-none">
                VoiceIQ
              </span>
              <span className="text-[11px] text-[#E6D5B8] tracking-wide truncate block mt-0.5">
                {currentUser ? getLoginId(currentUser) : 'Student Studio'}
              </span>
            </div>
          </div>

          {/* Desktop Navigation Pills */}
          <nav className="hidden md:flex items-center gap-1.5 bg-[#1B1915] border border-white/10 rounded-2xl p-1.5">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onChangeTab(item.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-[#E6D5B8] text-[#1F1E19] shadow-sm'
                      : 'text-[#ECE8DD] hover:text-white hover:bg-white/10'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {pendingCount > 0 && (
              <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#E6D5B8]/20 border border-[#E6D5B8]/40 text-[#E6D5B8] text-xs font-semibold">
                <span className="w-2 h-2 rounded-full bg-[#E6D5B8] animate-pulse" />
                Analyzing ({pendingCount})
              </div>
            )}
            <button
              onClick={onStartPractice}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#E6D5B8] hover:bg-[#EFE2CA] text-[#1F1E19] text-xs font-bold shadow-sm transition-all cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
              Practice
            </button>
            <button
              onClick={logout}
              title="Sign Out"
              aria-label="Sign Out"
              className="p-2 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 text-[#ECE8DD] transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 pt-6 pb-28 md:pb-12">
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            {/* Editorial Welcome Card */}
            <div className="glass-olive rounded-[28px] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <p className="text-xs uppercase tracking-wider text-[#6E6756] font-semibold flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-[#8C4A3C]" />
                  Your Speaking Space
                </p>
                <h1 className="font-editorial text-4xl sm:text-5xl font-bold tracking-tight text-[#1F1E19] leading-[1.08]">
                  Welcome back, {firstName}.
                </h1>
                <p className="text-sm sm:text-base text-[#4A483F] leading-relaxed">
                  {dashboard && dashboard.practiceSessionsCount > 0
                    ? `You have completed ${dashboard.practiceSessionsCount} speaking session${
                        dashboard.practiceSessionsCount === 1 ? '' : 's'
                      }. Next coaching focus: ${skillSummary.weakest}.`
                    : 'Choose a prompt or speak freely in your private practice studio to get verbatim Whisper transcripts and acoustic feedback.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  onClick={onStartPractice}
                  className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-full bg-[#26241E] hover:bg-[#1F1E19] text-[#F7F5EE] font-semibold text-sm shadow-md transition-all cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  Start Speaking Session
                </button>
                <button
                  onClick={loadDashboard}
                  disabled={isLoading}
                  title="Refresh dashboard"
                  aria-label="Refresh dashboard"
                  className="p-3.5 rounded-full bg-[#EAE5D9] hover:bg-[#DFD9C9] border border-[#C9C2B2] text-[#1F1E19] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {errorMessage && (
              <div className="glass-olive rounded-2xl p-4 border-[#8E3B2E]/40 flex items-center justify-between gap-4">
                <p className="text-sm font-medium text-[#8E3B2E]">{errorMessage}</p>
                <button
                  onClick={loadDashboard}
                  className="px-4 py-1.5 rounded-full bg-[#26241E] text-[#F7F5EE] text-xs font-semibold cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {isLoading && !dashboard ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="glass-olive rounded-[24px] h-48 animate-pulse"
                  />
                ))}
              </div>
            ) : dashboard ? (
              <>
                {/* 3 High-Contrast Ivory Metric Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  <div className="glass-olive rounded-[24px] p-6 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-xs uppercase tracking-wider text-[#6E6756] font-semibold">
                        Overall Readiness
                      </span>
                      <div className="w-8 h-8 rounded-full bg-[#EAE5D9] border border-[#C9C2B2] flex items-center justify-center text-[#1F1E19]">
                        <Target className="w-4 h-4" />
                      </div>
                    </div>
                    <div className="my-4 flex items-baseline gap-2">
                      <span className="font-editorial text-5xl font-bold text-[#1F1E19]">
                        {Math.round(dashboard.overallPerformance)}
                      </span>
                      <span className="text-sm font-medium text-[#4A483F]">/ 100 avg score</span>
                    </div>
                    <button
                      onClick={() => onChangeTab('progress')}
                      className="w-full py-2.5 rounded-full bg-[#EAE5D9] hover:bg-[#DFD9C9] border border-[#C9C2B2] text-[#1F1E19] text-xs font-semibold transition-colors cursor-pointer"
                    >
                      View Growth Curve
                    </button>
                  </div>

                  <div className="glass-olive rounded-[24px] p-6 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                      <span className="text-xs uppercase tracking-wider text-[#6E6756] font-semibold">
                        Practice Rhythm
                      </span>
                      <div className="w-8 h-8 rounded-full bg-[#EAE5D9] border border-[#C9C2B2] flex items-center justify-center text-[#8C4A3C]">
                        <Flame className="w-4 h-4" />
                      </div>
                    </div>
                    <div className="my-4 flex items-baseline gap-4">
                      <div>
                        <span className="font-editorial text-5xl font-bold text-[#1F1E19]">
                          {dashboard.practiceSessionsCount}
                        </span>
                        <span className="text-sm font-medium text-[#4A483F] ml-1.5">sessions</span>
                      </div>
                      <div className="pl-4 border-l border-[#DED9CC]">
                        <span className="font-editorial text-3xl font-bold text-[#1F1E19]">
                          {dashboard.recentScore !== null
                            ? Math.round(dashboard.recentScore)
                            : '—'}
                        </span>
                        <span className="text-xs font-medium text-[#6E6756] block">
                          latest score
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={onStartPractice}
                      className="w-full py-2.5 rounded-full bg-[#EAE5D9] hover:bg-[#DFD9C9] border border-[#C9C2B2] text-[#1F1E19] text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Record Another
                    </button>
                  </div>

                  {/* Skill Profile */}
                  <div className="glass-olive rounded-[24px] p-6 flex flex-col justify-between">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs uppercase tracking-wider text-[#6E6756] font-semibold">
                        Recent Skill Profile
                      </span>
                      <Award className="w-4 h-4 text-[#9A6B26]" />
                    </div>
                    <div>
                      <MetricBar
                        title="Fluency"
                        score={skillSummary.fluency}
                        icon={<Activity className="w-3.5 h-3.5" />}
                      />
                      <MetricBar
                        title="Clarity"
                        score={skillSummary.clarity}
                        icon={<Volume2 className="w-3.5 h-3.5" />}
                      />
                      <MetricBar
                        title="Confidence"
                        score={skillSummary.confidence}
                        icon={<Sparkles className="w-3.5 h-3.5" />}
                      />
                    </div>
                    <p className="text-xs text-[#4A483F] mt-2">
                      Next focus:{' '}
                      <span className="font-bold text-[#1F1E19]">{skillSummary.weakest}</span>
                    </p>
                  </div>
                </div>

                {/* Recent Dialogues Card */}
                <div className="glass-olive rounded-[28px] p-6 sm:p-7">
                  <div className="flex items-center justify-between mb-5 gap-3">
                    <div>
                      <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#1F1E19]">
                        Recent Dialogues
                      </h2>
                      <p className="text-xs sm:text-sm text-[#4A483F] mt-0.5">
                        Tap any session to inspect transcript, filler markers, and coaching
                      </p>
                    </div>
                    {dashboard.recentSessions.length > 0 && (
                      <button
                        onClick={() => onChangeTab('history')}
                        className="px-4 py-2 rounded-full bg-[#EAE5D9] hover:bg-[#DFD9C9] border border-[#C9C2B2] text-xs font-semibold text-[#1F1E19] transition-colors shrink-0 cursor-pointer"
                      >
                        See all
                      </button>
                    )}
                  </div>

                  {dashboard.recentSessions.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#C9C2B2] bg-[#EAE5D9]/45 p-8 text-center">
                      <p className="font-editorial text-2xl font-bold text-[#1F1E19] mb-1">
                        No sessions recorded yet
                      </p>
                      <p className="text-sm text-[#4A483F] mb-4">
                        Your voice transcripts and coaching reflections will appear here.
                      </p>
                      <button
                        onClick={onStartPractice}
                        className="px-6 py-2.5 rounded-full bg-[#26241E] hover:bg-[#1F1E19] text-[#F7F5EE] text-xs font-bold cursor-pointer"
                      >
                        Begin First Practice
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {dashboard.recentSessions.map((session) => (
                        <button
                          key={session.id}
                          onClick={() => onOpenSession(session.id)}
                          className="w-full text-left rounded-2xl bg-[#EAE5D9]/60 hover:bg-[#EAE5D9] border border-[#DED9CC] p-4 flex items-center gap-4 transition-all cursor-pointer group"
                        >
                          <ScoreBadge
                            score={session.overallScore ?? 0}
                            size={52}
                            showLabel={false}
                            tone="olive"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="font-editorial text-xl font-bold text-[#1F1E19] truncate">
                              {session.prompt || 'Open Speaking Practice'}
                            </p>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-[#4A483F] font-medium mt-1">
                              <span>{formatShortDateTime(session.createdAt)}</span>
                              {session.analysis?.wordsPerMinute ? (
                                <span>{Math.round(session.analysis.wordsPerMinute)} WPM</span>
                              ) : null}
                              {session.analysis ? (
                                <span>Fillers: {session.analysis.fillerWordCount}</span>
                              ) : null}
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-[#6E6756] group-hover:translate-x-0.5 transition-transform shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        )}

        {activeTab === 'history' && <HistoryScreen onOpenSession={onOpenSession} />}
        {activeTab === 'progress' && <ProgressScreen />}
        {activeTab === 'profile' && (
          <ProfileScreen
            onOpenChangeEmail={onOpenChangeEmail}
            onOpenChangePassword={onOpenChangePassword}
          />
        )}
      </main>

      {/* Mobile Floating Dock */}
      <div className="md:hidden fixed bottom-4 inset-x-4 z-40">
        <div className="bg-[#26241E] border border-white/15 rounded-2xl p-1.5 flex items-center justify-between shadow-2xl">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onChangeTab(item.id)}
                className={`flex-1 flex flex-col items-center justify-center gap-1 py-2 rounded-xl text-[11px] font-semibold transition-all cursor-pointer ${
                  active ? 'bg-[#E6D5B8] text-[#1F1E19]' : 'text-[#ECE8DD]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            onClick={onStartPractice}
            className="ml-1 px-3.5 py-2.5 rounded-xl bg-[#8C4A3C] text-[#F7F5EE] flex flex-col items-center justify-center gap-1 text-[11px] font-bold shadow cursor-pointer"
          >
            <Mic className="w-4 h-4" />
            <span>Speak</span>
          </button>
        </div>
      </div>
    </div>
  );
};
