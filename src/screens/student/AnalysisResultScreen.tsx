import React, { useMemo } from 'react';
import {
  ArrowLeft,
  Mic,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Activity,
  Volume2,
  BookOpen,
  Gauge,
  MessageSquareQuote,
  PauseCircle,
  Waves,
  Target,
  Compass,
} from 'lucide-react';
import { PracticeSessionModel, FillerPosition } from '../../types/models';
import { formatSessionDate } from '../../utils/constants';
import { ScoreBadge } from '../../components/ScoreBadge';

interface AnalysisResultScreenProps {
  session: PracticeSessionModel;
  onBack: () => void;
  onPracticeAnother?: () => void;
  isAdminView?: boolean;
}

function renderHighlightedTranscript(transcript: string, positions: FillerPosition[]) {
  if (!transcript) return null;

  const valid = [...positions]
    .filter((p) => p.start >= 0 && p.end > p.start && p.end <= transcript.length)
    .sort((a, b) => a.start - b.start);

  if (valid.length === 0) {
    const regex = /\b(um|uh|like|you know|basically|actually|so)\b/gi;
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(transcript)) !== null) {
      if (match.index > lastIndex) {
        parts.push(transcript.slice(lastIndex, match.index));
      }
      parts.push(
        <mark
          key={`${match.index}-${match[0]}`}
          className="px-1.5 py-0.5 rounded bg-[#8E3B2E]/15 text-[#8E3B2E] font-semibold underline decoration-[#8E3B2E]/60"
        >
          {match[0]}
        </mark>
      );
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < transcript.length) {
      parts.push(transcript.slice(lastIndex));
    }
    return parts;
  }

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  valid.forEach((pos, idx) => {
    if (pos.start < cursor) return;
    if (pos.start > cursor) {
      nodes.push(transcript.slice(cursor, pos.start));
    }
    nodes.push(
      <mark
        key={`${idx}-${pos.start}`}
        title={`Filler detected: "${pos.filler}"`}
        className="px-1.5 py-0.5 rounded bg-[#8E3B2E]/15 text-[#8E3B2E] font-semibold underline decoration-[#8E3B2E]/60"
      >
        {transcript.slice(pos.start, pos.end)}
      </mark>
    );
    cursor = pos.end;
  });
  if (cursor < transcript.length) {
    nodes.push(transcript.slice(cursor));
  }
  return nodes;
}

export const AnalysisResultScreen: React.FC<AnalysisResultScreenProps> = ({
  session,
  onBack,
  onPracticeAnother,
  isAdminView = false,
}) => {
  const analysis = session.analysis;
  const structured = analysis?.structuredFeedback;

  const overall = Math.round(session.overallScore ?? 0);
  const fluency = Math.round(analysis?.fluencyScore ?? 0);
  const clarity = Math.round(
    structured?.clarityScore ?? analysis?.pronunciationScore ?? 0
  );
  const confidence = Math.round(analysis?.confidenceScore ?? 0);
  const vocabulary = Math.round(analysis?.vocabularyScore ?? 0);
  const relevance =
    structured?.relevanceScore !== undefined ? Math.round(structured.relevanceScore) : null;
  const isOnTopic = structured?.isOnTopic ?? (relevance === null ? true : relevance >= 60);
  const wpm = Math.round(analysis?.wordsPerMinute ?? 0);
  const fillers = analysis?.fillerWordCount ?? 0;

  const fillerBreakdownEntries = useMemo(
    () =>
      Object.entries(structured?.fillerBreakdown ?? {}).filter(([, count]) => Number(count) > 0),
    [structured?.fillerBreakdown]
  );

  const scoreTiles = [
    ...(relevance !== null
      ? [
          {
            label: 'Topic Relevance',
            value: `${relevance}%`,
            icon: <Target className="w-4 h-4" />,
            badge: isOnTopic ? 'On Topic' : 'Off Topic',
            badgeClass: isOnTopic
              ? 'bg-[#3E5C45]/15 text-[#3E5C45]'
              : 'bg-[#8E3B2E]/15 text-[#8E3B2E]',
          },
        ]
      : []),
    { label: 'Fluency', value: `${fluency}%`, icon: <Activity className="w-4 h-4" /> },
    { label: 'Clarity', value: `${clarity}%`, icon: <Volume2 className="w-4 h-4" /> },
    { label: 'Confidence', value: `${confidence}%`, icon: <Sparkles className="w-4 h-4" /> },
    { label: 'Vocabulary', value: `${vocabulary}%`, icon: <BookOpen className="w-4 h-4" /> },
    { label: 'Pace', value: `${wpm} WPM`, icon: <Gauge className="w-4 h-4" /> },
    { label: 'Fillers', value: `${fillers}`, icon: <PauseCircle className="w-4 h-4" /> },
  ];

  const showOffTopicAlert =
    structured && (!isOnTopic || (relevance !== null && relevance < 65));

  return (
    <div className="min-h-screen bg-editorial-rose text-[#1F1E19] flex flex-col">
      {/* High-Contrast Charcoal Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#DED9CC] bg-[#26241E] text-[#ECE8DD] shadow-sm">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#ECE8DD] hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            {isAdminView ? 'Back to Student' : 'Back'}
          </button>
          <span className="text-xs uppercase tracking-wider text-[#E6D5B8] font-semibold">
            {formatSessionDate(session.createdAt)}
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 py-8 pb-16 space-y-6">
        {/* Hero Quote + Score Header */}
        <section className="glass-rose rounded-[28px] p-6 sm:p-9 relative overflow-hidden">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex-1 min-w-0 space-y-3">
              <div
                aria-hidden="true"
                className="font-editorial text-7xl leading-none text-[#8C4A3C]/45 select-none -mb-5"
              >
                “
              </div>
              <h1 className="font-editorial text-3xl sm:text-5xl font-bold text-[#1F1E19] leading-[1.1]">
                {session.prompt || 'Open Speaking Reflection'}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider text-[#6E6756] font-semibold">
                {structured?.expectedFramework && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#26241E] text-[#E6D5B8]">
                    Framework: {structured.expectedFramework}
                  </span>
                )}
                <span>
                  {structured
                    ? `${structured.activeSpeakingSeconds.toFixed(1)}s active speech • ${
                        structured.pauseCount
                      } pauses • ${Math.round(structured.hesitationRatio * 100)}% hesitation`
                    : 'Whisper + Acoustic + Gemini Evaluation'}
                </span>
              </div>
            </div>

            <div className="rounded-[24px] bg-[#EAE5D9] border border-[#C9C2B2] px-7 py-5 flex flex-col items-center justify-center shrink-0">
              <ScoreBadge score={overall} size={84} showLabel tone="rose" />
              <span className="text-[11px] uppercase tracking-wider text-[#6E6756] font-semibold mt-2">
                Overall Score
              </span>
            </div>
          </div>
        </section>

        {/* Off-Topic / Prompt Alignment Callout */}
        {showOffTopicAlert && structured?.relevanceNote && (
          <section className="rounded-[24px] bg-[#F7F5EE] border-2 border-[#8E3B2E] p-5 sm:p-6 shadow-md flex items-start gap-4">
            <div className="w-10 h-10 rounded-full bg-[#8E3B2E]/15 text-[#8E3B2E] flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-editorial text-2xl font-bold text-[#8E3B2E]">
                {!isOnTopic
                  ? 'Off-Topic / Generic Response Detected'
                  : 'Prompt Coverage Needs Focus'}
              </h2>
              <p className="text-sm text-[#1F1E19] leading-relaxed">{structured.relevanceNote}</p>
            </div>
          </section>
        )}

        {/* Metric Pill Cards (Including Topic Relevance) */}
        <section className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {scoreTiles.map((tile) => (
            <div
              key={tile.label}
              className="glass-rose rounded-[20px] p-4 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-[#6E6756] gap-1">
                <span className="text-[10px] uppercase tracking-wider font-semibold">
                  {tile.label}
                </span>
                {tile.icon}
              </div>
              <div className="mt-2">
                <p className="font-editorial text-3xl font-bold text-[#1F1E19]">{tile.value}</p>
                {'badge' in tile && tile.badge && (
                  <span
                    className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${tile.badgeClass}`}
                  >
                    {tile.badge}
                  </span>
                )}
              </div>
            </div>
          ))}
        </section>

        {/* Question Alignment & Framework Check */}
        {(structured?.relevanceNote || structured?.frameworkAdherence) && (
          <section className="glass-rose rounded-[24px] p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
            {structured.relevanceNote && (
              <div className="space-y-1.5">
                <p className="text-xs uppercase tracking-wider text-[#6E6756] font-semibold flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-[#8C4A3C]" />
                  Prompt Relevance Assessment
                </p>
                <p className="text-sm text-[#1F1E19] leading-relaxed">{structured.relevanceNote}</p>
              </div>
            )}
            {structured.frameworkAdherence && (
              <div className="space-y-1.5">
                <p className="text-xs uppercase tracking-wider text-[#6E6756] font-semibold flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-[#3E5C45]" />
                  Framework Adherence ({structured.expectedFramework || 'Structure'})
                </p>
                <p className="text-sm text-[#1F1E19] leading-relaxed">
                  {structured.frameworkAdherence}
                </p>
              </div>
            )}
          </section>
        )}

        {/* Verbatim Transcript with Filler Highlighting */}
        <section className="glass-rose rounded-[28px] p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <MessageSquareQuote className="w-5 h-5 text-[#8C4A3C]" />
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#1F1E19]">
                Verbatim Transcript
              </h2>
            </div>
            {fillerBreakdownEntries.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {fillerBreakdownEntries.map(([word, count]) => (
                  <span
                    key={word}
                    className="px-2.5 py-1 rounded-full bg-[#8E3B2E]/10 border border-[#8E3B2E]/20 text-[#8E3B2E] text-[11px] font-semibold"
                  >
                    “{word}” × {count}
                  </span>
                ))}
              </div>
            )}
          </div>

          {session.transcript ? (
            <p className="text-sm sm:text-base leading-relaxed text-[#4A483F]">
              {renderHighlightedTranscript(
                session.transcript,
                structured?.fillerPositions ?? []
              )}
            </p>
          ) : (
            <p className="text-sm italic text-[#6E6756]">No transcript captured for this session.</p>
          )}
        </section>

        {/* 3-Column Structured Coaching */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Strengths */}
          <div className="glass-rose rounded-[24px] p-6 space-y-3">
            <div className="flex items-center gap-2 text-[#1F1E19]">
              <CheckCircle2 className="w-4 h-4 text-[#3E5C45]" />
              <h3 className="font-editorial text-2xl font-bold">What Went Well</h3>
            </div>
            {structured && structured.strengths.length > 0 ? (
              <ul className="space-y-2.5 text-xs sm:text-sm text-[#4A483F] leading-relaxed">
                {structured.strengths.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#3E5C45] shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs sm:text-sm text-[#4A483F] leading-relaxed">
                {analysis?.feedback || 'Detailed feedback was recorded for this session.'}
              </p>
            )}
          </div>

          {/* Improvements */}
          <div className="glass-rose rounded-[24px] p-6 space-y-3">
            <div className="flex items-center gap-2 text-[#1F1E19]">
              <AlertTriangle className="w-4 h-4 text-[#9A6B26]" />
              <h3 className="font-editorial text-2xl font-bold">Areas to Improve</h3>
            </div>
            {structured && structured.improvements.length > 0 ? (
              <ul className="space-y-2.5 text-xs sm:text-sm text-[#4A483F] leading-relaxed">
                {structured.improvements.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#9A6B26] shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs sm:text-sm text-[#4A483F] leading-relaxed">
                Reduce filler hesitations and keep pacing steady between 120–155 WPM.
              </p>
            )}
          </div>

          {/* Polished Sample Answer */}
          <div className="glass-rose rounded-[24px] p-6 space-y-3">
            <div className="flex items-center gap-2 text-[#1F1E19]">
              <Sparkles className="w-4 h-4 text-[#8C4A3C]" />
              <h3 className="font-editorial text-2xl font-bold">Polished Sample</h3>
            </div>
            <p className="text-xs sm:text-sm text-[#4A483F] leading-relaxed">
              {structured?.improvedVersion ||
                analysis?.feedback ||
                'Try opening with a direct thesis sentence before walking through your supporting example.'}
            </p>
          </div>
        </section>

        {/* Acoustic Diagnostics */}
        {structured && (
          <section className="glass-rose rounded-[24px] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#4A483F]">
            <div className="flex items-center gap-2 font-bold text-[#1F1E19]">
              <Waves className="w-4 h-4 text-[#8C4A3C]" />
              Acoustic Telemetry
            </div>
            <div className="flex flex-wrap items-center gap-6">
              <span>
                Acoustic Confidence:{' '}
                <strong className="text-[#1F1E19]">
                  {Math.round(structured.acousticConfidenceScore)}%
                </strong>
              </span>
              <span>
                RMS Energy Stability:{' '}
                <strong className="text-[#1F1E19]">
                  {Math.round(structured.rmsStability)}%
                </strong>
              </span>
              <span>
                Pitch Stability:{' '}
                <strong className="text-[#1F1E19]">
                  {Math.round(structured.pitchStability)}%
                </strong>
              </span>
              <span>
                Grammar:{' '}
                <strong className="text-[#1F1E19]">
                  {Math.round(analysis?.grammarScore ?? 0)}%
                </strong>
              </span>
            </div>
          </section>
        )}

        {/* Primary CTA Button */}
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
          {!isAdminView && onPracticeAnother && (
            <button
              onClick={onPracticeAnother}
              className="w-full sm:w-auto min-w-[260px] px-8 py-4 rounded-2xl bg-[#8C4A3C] hover:bg-[#7A3F33] text-[#F7F5EE] font-semibold text-sm shadow-lg inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer"
            >
              <Mic className="w-4 h-4" />
              Practice Another Prompt
            </button>
          )}
          <button
            onClick={onBack}
            className="w-full sm:w-auto px-7 py-4 rounded-2xl bg-[#EAE5D9] hover:bg-[#DFD9C9] border border-[#C9C2B2] text-[#1F1E19] font-semibold text-sm transition-colors cursor-pointer"
          >
            {isAdminView ? 'Return to Student Overview' : 'Return to Space'}
          </button>
        </div>
      </main>
    </div>
  );
};
