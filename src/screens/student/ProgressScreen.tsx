import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  TrendingUp,
  RefreshCw,
  Sparkles,
  Award,
  Activity,
  Volume2,
  BookOpen,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAnalysisWatcher } from '../../context/AnalysisWatcherContext';
import { apiService } from '../../services/apiService';
import { PracticeSessionModel } from '../../types/models';
import { formatShortDate } from '../../utils/constants';
import { MetricBar } from '../../components/ScoreBadge';

export const ProgressScreen: React.FC = () => {
  const { currentUser } = useAuth();
  const token = currentUser?.token ?? null;
  const { completedCount } = useAnalysisWatcher();

  const [sessions, setSessions] = useState<PracticeSessionModel[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadProgress = useCallback(async () => {
    if (!currentUser || !token) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiService.getStudentHistory(currentUser.id, token);
      setSessions(data);
    } catch (e: unknown) {
      setErrorMessage(e instanceof Error ? e.message : 'Unable to load progress');
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, token]);

  useEffect(() => {
    loadProgress();
  }, [loadProgress, completedCount]);

  const ordered = useMemo(
    () => [...sessions].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
    [sessions]
  );

  const chartData = useMemo(
    () =>
      ordered.map((s) => ({
        date: formatShortDate(s.createdAt),
        score: Math.round(s.overallScore ?? 0),
      })),
    [ordered]
  );

  const stats = useMemo(() => {
    const withAnalysis = sessions.filter((s) => s.analysis !== null);
    const bestScore = sessions.reduce((m, s) => Math.max(m, s.overallScore ?? 0), 0);
    if (withAnalysis.length === 0) {
      return {
        bestScore,
        fluency: 0,
        clarity: 0,
        confidence: 0,
        vocabulary: 0,
        weakest: 'Clarity',
      };
    }
    const avg = (fn: (s: PracticeSessionModel) => number) =>
      withAnalysis.reduce((acc, s) => acc + fn(s), 0) / withAnalysis.length;
    const fluency = avg((s) => s.analysis?.fluencyScore ?? 0);
    const clarity = avg(
      (s) => s.analysis?.structuredFeedback?.clarityScore ?? s.analysis?.pronunciationScore ?? 0
    );
    const confidence = avg((s) => s.analysis?.confidenceScore ?? 0);
    const vocabulary = avg((s) => s.analysis?.vocabularyScore ?? 0);

    const weakest = [
      { label: 'Fluency', val: fluency },
      { label: 'Clarity', val: clarity },
      { label: 'Confidence', val: confidence },
      { label: 'Vocabulary', val: vocabulary },
    ].sort((a, b) => a.val - b.val)[0].label;

    return { bestScore, fluency, clarity, confidence, vocabulary, weakest };
  }, [sessions]);

  const chartGeometry = useMemo(() => {
    if (chartData.length === 0) return null;
    const width = 640;
    const height = 220;
    const padX = 34;
    const padY = 26;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const points = chartData.map((d, i) => {
      const x =
        chartData.length === 1
          ? padX + innerW / 2
          : padX + (i / (chartData.length - 1)) * innerW;
      const y = padY + (1 - Math.max(0, Math.min(100, d.score)) / 100) * innerH;
      return { x, y, ...d };
    });

    const linePath = points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const baselineY = padY + innerH;
    const areaPath =
      points.length === 1
        ? ''
        : `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${baselineY.toFixed(
            1
          )} L ${points[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`;

    return { width, height, padX, padY, innerH, points, linePath, areaPath };
  }, [chartData]);

  return (
    <div className="space-y-6">
      <div className="glass-olive rounded-[28px] p-6 sm:p-8 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-[#6E6756] font-semibold flex items-center gap-2">
            <TrendingUp className="w-3.5 h-3.5 text-[#8C4A3C]" />
            Longitudinal Analytics
          </p>
          <h1 className="font-editorial text-4xl font-bold text-[#1F1E19] mt-1">
            Voice Progress & Trajectory
          </h1>
        </div>
        <button
          onClick={loadProgress}
          disabled={isLoading}
          title="Refresh analytics"
          aria-label="Refresh analytics"
          className="p-3 rounded-full bg-[#EAE5D9] hover:bg-[#DFD9C9] border border-[#C9C2B2] text-[#1F1E19] cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {errorMessage && (
        <div className="glass-olive rounded-2xl p-4 text-sm font-medium text-[#8E3B2E]">
          {errorMessage}
        </div>
      )}

      {isLoading && sessions.length === 0 ? (
        <div className="glass-olive rounded-[28px] h-72 animate-pulse" />
      ) : (
        <>
          <div className="glass-olive rounded-[28px] p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <div>
                <h2 className="font-editorial text-2xl font-bold text-[#1F1E19]">
                  Overall Score Over Time
                </h2>
                <p className="text-xs sm:text-sm text-[#4A483F]">
                  Computed from your Whisper + Librosa + Gemini evaluations
                </p>
              </div>
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#EAE5D9] border border-[#C9C2B2] text-xs font-bold text-[#1F1E19]">
                <Award className="w-3.5 h-3.5 text-[#3E5C45]" />
                Peak Score: {Math.round(stats.bestScore)}
              </div>
            </div>

            {!chartGeometry ? (
              <div className="h-56 flex items-center justify-center rounded-2xl border border-dashed border-[#C9C2B2] bg-[#EAE5D9]/45 text-sm font-medium text-[#4A483F]">
                Complete at least 1 speaking session to plot your trajectory.
              </div>
            ) : (
              <div className="w-full overflow-hidden">
                <svg
                  viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
                  className="w-full h-56 overflow-visible"
                >
                  <defs>
                    <linearGradient id="oliveScoreFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3E5C45" stopOpacity="0.32" />
                      <stop offset="100%" stopColor="#3E5C45" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>

                  {[0, 25, 50, 75, 100].map((tick) => {
                    const y =
                      chartGeometry.padY + (1 - tick / 100) * chartGeometry.innerH;
                    return (
                      <g key={tick}>
                        <line
                          x1={chartGeometry.padX}
                          y1={y}
                          x2={chartGeometry.width - chartGeometry.padX}
                          y2={y}
                          stroke="#DED9CC"
                          strokeDasharray="4 4"
                        />
                        <text x={4} y={y + 4} fill="#6E6756" fontSize="10" fontWeight="600">
                          {tick}
                        </text>
                      </g>
                    );
                  })}

                  {chartGeometry.areaPath && (
                    <path d={chartGeometry.areaPath} fill="url(#oliveScoreFill)" />
                  )}
                  {chartGeometry.points.length > 1 && (
                    <path
                      d={chartGeometry.linePath}
                      fill="none"
                      stroke="#26241E"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {chartGeometry.points.map((pt, idx) => (
                    <g key={idx}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r="5.5"
                        fill="#8C4A3C"
                        stroke="#F7F5EE"
                        strokeWidth="2.5"
                      />
                      <text
                        x={pt.x}
                        y={pt.y - 11}
                        textAnchor="middle"
                        fill="#1F1E19"
                        fontSize="11"
                        fontWeight="700"
                      >
                        {pt.score}
                      </text>
                      <text
                        x={pt.x}
                        y={chartGeometry.height - 4}
                        textAnchor="middle"
                        fill="#4A483F"
                        fontSize="10"
                        fontWeight="600"
                      >
                        {pt.date}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="glass-olive rounded-[24px] p-6 space-y-2">
              <h3 className="font-editorial text-2xl font-bold text-[#1F1E19] mb-2">
                Average Skill Pillars
              </h3>
              <MetricBar
                title="Fluency"
                score={stats.fluency}
                icon={<Activity className="w-4 h-4" />}
              />
              <MetricBar
                title="Clarity"
                score={stats.clarity}
                icon={<Volume2 className="w-4 h-4" />}
              />
              <MetricBar
                title="Confidence"
                score={stats.confidence}
                icon={<Sparkles className="w-4 h-4" />}
              />
              <MetricBar
                title="Vocabulary"
                score={stats.vocabulary}
                icon={<BookOpen className="w-4 h-4" />}
              />
            </div>

            <div className="glass-olive rounded-[24px] p-6 flex flex-col justify-between">
              <div className="space-y-3">
                <p className="text-xs uppercase tracking-wider text-[#6E6756] font-semibold flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-[#8C4A3C]" />
                  Coaching Recommendation
                </p>
                <h3 className="font-editorial text-3xl font-bold text-[#1F1E19]">
                  Prioritize {stats.weakest}
                </h3>
                <p className="text-sm text-[#4A483F] leading-relaxed">
                  {stats.weakest === 'Fluency' &&
                    'Aim for steady pacing between 120–155 WPM and replace filler pauses with silent half-second breaths.'}
                  {stats.weakest === 'Clarity' &&
                    'Articulate word endings cleanly and structure answers into clear opening, point, and takeaway sentences.'}
                  {stats.weakest === 'Confidence' &&
                    'Keep vocal energy steady from start to finish and avoid trailing off at the end of sentences.'}
                  {stats.weakest === 'Vocabulary' &&
                    'Swap repetitive generic adjectives for precise verbs and domain-specific phrasing.'}
                </p>
              </div>
              <div className="mt-5 pt-4 border-t border-[#DED9CC] flex items-center justify-between text-xs text-[#4A483F]">
                <span className="font-medium">Total Sessions Analyzed</span>
                <span className="font-bold text-[#1F1E19]">{sessions.length}</span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
