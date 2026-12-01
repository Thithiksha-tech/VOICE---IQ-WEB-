import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  ArrowLeft,
  Mic,
  Square,
  Play,
  Pause,
  Trash2,
  Upload,
  RefreshCw,
  Sparkles,
  Bell,
  Edit3,
  Check,
  AlertCircle,
  Compass,
  Layers,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAnalysisWatcher } from '../../context/AnalysisWatcherContext';
import { useAudioRecorder } from '../../hooks/useAudioRecorder';
import { apiService } from '../../services/apiService';
import { PracticeQuestionItem, PracticeSessionModel } from '../../types/models';

interface PracticeScreenProps {
  initialPrompt?: string;
  onBack: () => void;
  onAnalysisComplete: (session: PracticeSessionModel) => void;
}

export const PracticeScreen: React.FC<PracticeScreenProps> = ({
  initialPrompt,
  onBack,
  onAnalysisComplete,
}) => {
  const { currentUser } = useAuth();
  const token = currentUser?.token ?? null;
  const { track, cancelJob, notifyInBackground, requestNotificationPermission } =
    useAnalysisWatcher();
  const recorder = useAudioRecorder();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bgSentRef = useRef(false);

  // Request & abort guards prevent stale question fetches or late /analyze results
  const questionAbortRef = useRef<AbortController | null>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);
  const questionReqIdRef = useRef(0);
  const analysisReqIdRef = useRef(0);
  const activeJobIdRef = useRef<number | null>(null);
  const activeQuestionRef = useRef<PracticeQuestionItem | null>(null);

  // In-memory Supabase unseen question cache per category::difficulty for instant <1ms switching
  const bankCacheRef = useRef<
    Record<string, { items: PracticeQuestionItem[]; note: string }>
  >({});

  const analysisTimerRef = useRef<number | null>(null);
  const analysisStartRef = useRef<number | null>(null);

  const [categories, setCategories] = useState<string[]>([]);
  const [difficulties, setDifficulties] = useState<string[]>([]);
  const [countsByCategory, setCountsByCategory] = useState<Record<string, number>>({});
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('All');
  const [isLoadingMeta, setIsLoadingMeta] = useState(false);

  const [currentQuestion, setCurrentQuestion] = useState<PracticeQuestionItem | null>(null);
  const [focusNote, setFocusNote] = useState('');
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(false);
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [questionsError, setQuestionsError] = useState<string | null>(null);

  const [isCustomMode, setIsCustomMode] = useState(Boolean(initialPrompt));
  const [customPrompt, setCustomPrompt] = useState(initialPrompt ?? '');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [analysisElapsedSec, setAnalysisElapsedSec] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    activeQuestionRef.current = currentQuestion;
  }, [currentQuestion]);

  const stopAnalysisTimer = useCallback(() => {
    if (analysisTimerRef.current !== null) {
      window.clearInterval(analysisTimerRef.current);
      analysisTimerRef.current = null;
    }
    analysisStartRef.current = null;
    setAnalysisElapsedSec(0);
  }, []);

  /**
   * Synchronously clears audio recordings, revokes blob URLs, stops timers,
   * cancels any in-flight speech analysis, and wipes stale errors.
   */
  const resetSessionState = useCallback(() => {
    recorder.deleteRecording();
    analysisAbortRef.current?.abort();
    analysisAbortRef.current = null;
    analysisReqIdRef.current += 1;
    if (activeJobIdRef.current !== null) {
      cancelJob(activeJobIdRef.current);
      activeJobIdRef.current = null;
    }
    bgSentRef.current = false;
    stopAnalysisTimer();
    setIsSubmitting(false);
    setSubmitError(null);
    setQuestionsError(null);
  }, [recorder, cancelJob, stopAnalysisTimer]);

  // Load dynamic categories & difficulties from Supabase speaking_questions on mount
  useEffect(() => {
    if (!token || initialPrompt) return;
    const ctrl = new AbortController();
    setIsLoadingMeta(true);
    apiService
      .getQuestionCategories(token, ctrl.signal)
      .then((res) => {
        if (ctrl.signal.aborted) return;
        setCategories(res.categories);
        setDifficulties(res.difficulties);
        setCountsByCategory(res.countsByCategory);
        if (res.categories.length > 0) {
          setSelectedCategory((prev) =>
            prev && res.categories.includes(prev) ? prev : res.categories[0]
          );
        }
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setQuestionsError(
          err instanceof Error ? err.message : 'Unable to load question categories.'
        );
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setIsLoadingMeta(false);
      });

    return () => ctrl.abort();
  }, [token, initialPrompt]);

  const fetchBatchIntoCache = useCallback(
    async (category: string, difficulty: string, excludeId?: number, silent = false) => {
      if (!token || !category) return;
      const cacheKey = `${category}::${difficulty}`;
      const reqId = ++questionReqIdRef.current;

      if (!silent) {
        questionAbortRef.current?.abort();
      }
      const ctrl = new AbortController();
      if (!silent) {
        questionAbortRef.current = ctrl;
        setIsLoadingQuestions(true);
      }

      try {
        const res = await apiService.getPracticeQuestions(
          category,
          8,
          token,
          false,
          ctrl.signal,
          difficulty,
          excludeId
        );
        if (ctrl.signal.aborted) return;
        const incoming = res.questions;
        if (incoming.length > 0) {
          const [first, ...rest] = incoming;
          bankCacheRef.current[cacheKey] = {
            items: silent ? incoming : rest,
            note: res.focusNote || '',
          };
          if (!silent && reqId === questionReqIdRef.current) {
            setCurrentQuestion(first);
            setFocusNote(res.focusNote || '');
            setQuestionsError(null);
          }
        }
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (!silent && reqId === questionReqIdRef.current) {
          setQuestionsError(
            err instanceof Error ? err.message : 'Unable to load speaking prompts.'
          );
        }
      } finally {
        if (!silent && reqId === questionReqIdRef.current) {
          setIsLoadingQuestions(false);
        }
      }
    },
    [token]
  );

  // Instant DB-first prompt load whenever category or difficulty changes
  useEffect(() => {
    if (initialPrompt || !selectedCategory) return;
    const cacheKey = `${selectedCategory}::${selectedDifficulty}`;
    const cached = bankCacheRef.current[cacheKey];

    if (cached && cached.items.length > 0) {
      const [nextItem, ...remaining] = cached.items;
      bankCacheRef.current[cacheKey] = { items: remaining, note: cached.note };
      setCurrentQuestion(nextItem);
      setFocusNote(cached.note);
      setIsLoadingQuestions(false);
      if (remaining.length <= 1) {
        void fetchBatchIntoCache(selectedCategory, selectedDifficulty, nextItem.id, true);
      }
      return;
    }

    void fetchBatchIntoCache(selectedCategory, selectedDifficulty, undefined, false);

    return () => {
      questionAbortRef.current?.abort();
    };
  }, [initialPrompt, selectedCategory, selectedDifficulty, fetchBatchIntoCache]);

  // Prefetch sibling categories silently in background once categories arrive so switching is instant
  useEffect(() => {
    if (!token || initialPrompt || categories.length === 0) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      categories.forEach((cat) => {
        const key = `${cat}::All`;
        if (!bankCacheRef.current[key] && cat !== selectedCategory) {
          apiService
            .getPracticeQuestions(cat, 6, token, false, ctrl.signal, 'All')
            .then((res) => {
              if (!ctrl.signal.aborted && res.questions.length > 0) {
                bankCacheRef.current[key] = {
                  items: res.questions,
                  note: res.focusNote || '',
                };
              }
            })
            .catch(() => {});
        }
      });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [token, initialPrompt, categories, selectedCategory]);

  // Cleanup everything on unmount
  useEffect(() => {
    return () => {
      questionAbortRef.current?.abort();
      analysisAbortRef.current?.abort();
      stopAnalysisTimer();
      if (activeJobIdRef.current !== null && !bgSentRef.current) {
        cancelJob(activeJobIdRef.current);
      }
    };
  }, [cancelJob, stopAnalysisTimer]);

  const handleCategorySwitch = (category: string) => {
    if (category === selectedCategory) return;
    resetSessionState();
    setIsGeneratingAI(false);
    setSelectedCategory(category);
  };

  const handleDifficultySwitch = (difficulty: string) => {
    if (difficulty === selectedDifficulty) return;
    resetSessionState();
    setIsGeneratingAI(false);
    setSelectedDifficulty(difficulty);
  };

  const handleToggleCustomMode = () => {
    resetSessionState();
    setIsCustomMode((prev) => !prev);
  };

  const handleNextBankPrompt = () => {
    if (!selectedCategory || isLoadingQuestions || isGeneratingAI) return;
    resetSessionState();

    const cacheKey = `${selectedCategory}::${selectedDifficulty}`;
    const cached = bankCacheRef.current[cacheKey];
    const currentId = currentQuestion?.id;

    if (cached && cached.items.length > 0) {
      const idx = cached.items.findIndex((item) => item.id !== currentId);
      const pickIndex = idx >= 0 ? idx : 0;
      const picked = cached.items[pickIndex];
      const remaining = cached.items.filter((_, i) => i !== pickIndex);
      bankCacheRef.current[cacheKey] = { items: remaining, note: cached.note };
      setCurrentQuestion(picked);
      setFocusNote(cached.note);
      if (remaining.length <= 1) {
        void fetchBatchIntoCache(selectedCategory, selectedDifficulty, picked.id, true);
      }
      return;
    }

    void fetchBatchIntoCache(selectedCategory, selectedDifficulty, currentId, false);
  };

  const handleGenerateAIVariation = async () => {
    if (!token || !selectedCategory || isGeneratingAI) return;
    resetSessionState();

    const reqId = ++questionReqIdRef.current;
    questionAbortRef.current?.abort();
    const ctrl = new AbortController();
    questionAbortRef.current = ctrl;

    setIsGeneratingAI(true);
    setIsLoadingQuestions(true);
    try {
      const res = await apiService.getPracticeQuestions(
        selectedCategory,
        1,
        token,
        true,
        ctrl.signal,
        selectedDifficulty,
        currentQuestion?.id
      );
      if (ctrl.signal.aborted || reqId !== questionReqIdRef.current) return;
      if (res.questions.length > 0) {
        setCurrentQuestion(res.questions[0]);
        setFocusNote(res.focusNote || '');
        setCountsByCategory((prev) => ({
          ...prev,
          [selectedCategory]: (prev[selectedCategory] ?? 0) + 1,
        }));
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError' || reqId !== questionReqIdRef.current) {
        return;
      }
      setQuestionsError(
        err instanceof Error ? err.message : 'Unable to generate AI prompt variation.'
      );
    } finally {
      if (reqId === questionReqIdRef.current) {
        setIsGeneratingAI(false);
        setIsLoadingQuestions(false);
      }
    }
  };

  const activePrompt = isCustomMode
    ? customPrompt.trim()
    : currentQuestion?.promptText?.trim() || '';

  const formatTimer = (secs: number) => {
    const safe = Math.max(0, Math.floor(secs));
    const mins = Math.floor(safe / 60);
    const rem = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const handleToggleRecord = async () => {
    setSubmitError(null);
    if (recorder.isRecording) {
      await recorder.stopRecording();
    } else {
      await recorder.startRecording();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSubmitError(null);
    await recorder.loadUploadedFile(file);
    e.target.value = '';
  };

  const handleSubmit = async () => {
    if (!token || !recorder.audioBlob || isSubmitting) return;
    if (!activePrompt) {
      setSubmitError('Please select a speaking prompt or enter a custom prompt first.');
      return;
    }

    const reqId = ++analysisReqIdRef.current;
    const submittedQuestionId = !isCustomMode ? currentQuestion?.id : undefined;
    const submittedPrompt = activePrompt;

    analysisAbortRef.current?.abort();
    const ctrl = new AbortController();
    analysisAbortRef.current = ctrl;

    setIsSubmitting(true);
    setSubmitError(null);
    bgSentRef.current = false;

    analysisStartRef.current = performance.now();
    setAnalysisElapsedSec(0);
    if (analysisTimerRef.current !== null) window.clearInterval(analysisTimerRef.current);
    analysisTimerRef.current = window.setInterval(() => {
      if (analysisStartRef.current === null) return;
      setAnalysisElapsedSec((performance.now() - analysisStartRef.current) / 1000);
    }, 200);

    try {
      await requestNotificationPermission();
      const jobId = await apiService.startAnalysis({
        audioBlob: recorder.audioBlob,
        filename: recorder.audioFileName || 'voiceiq_recording.webm',
        prompt: submittedPrompt,
        questionText: submittedPrompt,
        durationSec: Math.max(1, recorder.recordingDuration),
        token,
        questionId: submittedQuestionId,
        signal: ctrl.signal,
      });

      if (ctrl.signal.aborted || reqId !== analysisReqIdRef.current) {
        return;
      }

      activeJobIdRef.current = jobId;
      const outcome = await track(jobId, token);

      if (bgSentRef.current || reqId !== analysisReqIdRef.current) return;

      if (!outcome.success || !outcome.sessionId) {
        throw new Error(outcome.error || 'Speech analysis failed. Please try again.');
      }

      const session = await apiService.getSessionDetail(outcome.sessionId, token, ctrl.signal);

      // Strict stale-response guard before navigating to results
      const currentActiveId = isCustomMode ? undefined : activeQuestionRef.current?.id;
      if (
        ctrl.signal.aborted ||
        reqId !== analysisReqIdRef.current ||
        (submittedQuestionId !== undefined && submittedQuestionId !== currentActiveId)
      ) {
        return;
      }

      stopAnalysisTimer();
      setIsSubmitting(false);
      activeJobIdRef.current = null;
      onAnalysisComplete(session);
    } catch (err: unknown) {
      if (
        (err as { name?: string })?.name === 'AbortError' ||
        bgSentRef.current ||
        reqId !== analysisReqIdRef.current
      ) {
        return;
      }
      setSubmitError(err instanceof Error ? err.message : 'Unable to complete analysis.');
      stopAnalysisTimer();
      setIsSubmitting(false);
      activeJobIdRef.current = null;
    }
  };

  const handleNotifyBackground = () => {
    if (activeJobIdRef.current !== null) {
      bgSentRef.current = true;
      notifyInBackground(activeJobIdRef.current);
    }
    stopAnalysisTimer();
    setIsSubmitting(false);
    onBack();
  };

  const analysisStepInfo =
    analysisElapsedSec < 2
      ? {
          step: 1,
          label: 'Transcribing your speech...',
          detail: 'Extracting verbatim Faster-Whisper word timestamps and duration.',
        }
      : analysisElapsedSec < 4
        ? {
            step: 2,
            label: 'Evaluating clarity, confidence & topic relevance...',
            detail: 'Checking vocal energy stability, filler words, and prompt alignment.',
          }
        : {
            step: 3,
            label: 'Finalizing your personalized coaching feedback...',
            detail: 'Tailoring framework suggestions and a polished rewrite to your answer.',
          };

  return (
    <div className="min-h-screen bg-editorial-olive text-[#1F1E19] flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#DED9CC] bg-[#26241E] text-[#ECE8DD] shadow-sm">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#ECE8DD] hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Space
          </button>
          <span className="font-editorial text-2xl font-bold text-[#F7F5EE]">
            Speaking Studio
          </span>
          <button
            onClick={handleToggleCustomMode}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
              isCustomMode
                ? 'bg-[#E6D5B8] text-[#1F1E19]'
                : 'bg-white/10 hover:bg-white/20 text-[#ECE8DD]'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            {isCustomMode ? 'Use Question Bank' : 'Custom Prompt'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
        {/* Prompt Selection Card */}
        <section className="glass-olive rounded-[28px] p-6 sm:p-8 space-y-5">
          {!isCustomMode && (
            <div className="space-y-4">
              {/* Category Selector Row */}
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#6E6756] font-semibold mb-2 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#8C4A3C]" />
                  Speaking Category
                </p>
                {isLoadingMeta && categories.length === 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="h-8 w-40 rounded-full bg-[#DED9CC] animate-pulse" />
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {categories.map((cat) => {
                      const active = selectedCategory === cat;
                      const count = countsByCategory[cat];
                      return (
                        <button
                          key={cat}
                          onClick={() => handleCategorySwitch(cat)}
                          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                            active
                              ? 'bg-[#26241E] text-[#F7F5EE] shadow-sm'
                              : 'bg-[#EAE5D9] hover:bg-[#DFD9C9] border border-[#C9C2B2] text-[#1F1E19]'
                          }`}
                        >
                          <span>{cat}</span>
                          {count !== undefined && (
                            <span
                              className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                                active
                                  ? 'bg-[#E6D5B8] text-[#1F1E19]'
                                  : 'bg-[#DED9CC] text-[#4A483F]'
                              }`}
                            >
                              {count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Difficulty Filter + Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#DED9CC]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] uppercase tracking-wider text-[#6E6756] font-semibold mr-1">
                    Difficulty:
                  </span>
                  {['All', ...difficulties].map((diff) => {
                    const active = selectedDifficulty === diff;
                    return (
                      <button
                        key={diff}
                        onClick={() => handleDifficultySwitch(diff)}
                        className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#8C4A3C] text-[#F7F5EE]'
                            : 'bg-[#EAE5D9] hover:bg-[#DFD9C9] border border-[#C9C2B2] text-[#1F1E19]'
                        }`}
                      >
                        {diff}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={handleNextBankPrompt}
                    disabled={isLoadingQuestions || isGeneratingAI || !selectedCategory}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#EAE5D9] hover:bg-[#DFD9C9] border border-[#C9C2B2] text-[#1F1E19] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        isLoadingQuestions && !isGeneratingAI ? 'animate-spin' : ''
                      }`}
                    />
                    New Prompt
                  </button>

                  <button
                    onClick={handleGenerateAIVariation}
                    disabled={isLoadingQuestions || isGeneratingAI || !selectedCategory}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#26241E] hover:bg-[#1F1E19] text-[#F7F5EE] text-xs font-bold transition-colors cursor-pointer disabled:opacity-55"
                  >
                    {isGeneratingAI ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 text-[#E6D5B8] animate-spin" />
                        <span>Crafting a fresh prompt...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-[#E6D5B8]" />
                        <span>Generate Fresh AI Variation</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {isCustomMode ? (
            <div className="space-y-3">
              <label className="text-xs uppercase tracking-wider text-[#6E6756] font-semibold flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-[#8C4A3C]" />
                Your Custom Prompt
              </label>
              <textarea
                rows={3}
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="Type any interview question, presentation opener, or reflection prompt..."
                className="w-full rounded-2xl bg-white border border-[#C9C2B2] text-[#1F1E19] placeholder:text-[#6E6756] p-4 font-editorial text-2xl leading-snug focus:outline-none focus:ring-2 focus:ring-[#26241E]/20"
              />
            </div>
          ) : (
            <div className="space-y-4">
              {isGeneratingAI && (
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#EAE5D9] border border-[#C9C2B2] text-xs font-semibold text-[#1F1E19]">
                  <Loader2 className="w-3.5 h-3.5 text-[#8C4A3C] animate-spin" />
                  <span>Crafting a fresh prompt for {selectedCategory}...</span>
                </div>
              )}

              {questionsError && (
                <div className="rounded-2xl bg-[#8E3B2E]/10 border border-[#8E3B2E]/30 p-3.5 text-xs font-semibold text-[#8E3B2E] flex items-center justify-between gap-3">
                  <span>{questionsError}</span>
                  <button
                    onClick={handleNextBankPrompt}
                    disabled={isLoadingQuestions}
                    className="px-3 py-1 rounded-full bg-[#26241E] text-[#F7F5EE] font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    Retry
                  </button>
                </div>
              )}

              {focusNote && !isGeneratingAI && (
                <p className="text-xs text-[#6E6756] font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#9A6B26] shrink-0" />
                  {focusNote}
                </p>
              )}

              {isLoadingQuestions && !currentQuestion ? (
                <div className="py-5 space-y-2.5 animate-pulse">
                  <div className="h-7 bg-[#DED9CC] rounded-xl w-3/4" />
                  <div className="h-7 bg-[#DED9CC] rounded-xl w-1/2" />
                </div>
              ) : currentQuestion ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-[#EAE5D9] border border-[#C9C2B2] text-[11px] font-bold text-[#1F1E19]">
                      {currentQuestion.difficulty}
                    </span>
                    {currentQuestion.subtopic && (
                      <span className="px-2.5 py-1 rounded-full bg-[#EAE5D9] border border-[#C9C2B2] text-[11px] font-semibold text-[#4A483F]">
                        {currentQuestion.subtopic}
                      </span>
                    )}
                    {currentQuestion.source === 'ai_variation' && (
                      <span className="px-2.5 py-1 rounded-full bg-[#3E5C45]/15 border border-[#3E5C45]/30 text-[11px] font-bold text-[#3E5C45]">
                        AI Variation
                      </span>
                    )}
                  </div>

                  <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#1F1E19] leading-[1.16]">
                    “{currentQuestion.promptText}”
                  </h1>

                  {/* Target Framework Badge + Key Elements */}
                  <div className="pt-1 flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#26241E] text-[#E6D5B8] text-xs font-bold">
                      <Compass className="w-3.5 h-3.5" />
                      Framework: {currentQuestion.expectedFramework}
                    </span>
                    {currentQuestion.keyElements.length > 0 && (
                      <span className="text-xs text-[#4A483F] font-medium">
                        Must cover: {currentQuestion.keyElements.join(' • ')}
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[#4A483F]">
                  Select a category above or switch to Custom Prompt to begin.
                </p>
              )}
            </div>
          )}
        </section>

        {/* Recording Studio Card */}
        <section className="glass-olive rounded-[28px] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col items-center text-center space-y-5">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#EAE5D9] border border-[#C9C2B2] text-xs font-semibold text-[#1F1E19]">
              <span
                className={`w-2 h-2 rounded-full ${
                  recorder.isRecording
                    ? 'bg-[#8E3B2E] animate-ping'
                    : recorder.hasRecording
                      ? 'bg-[#3E5C45]'
                      : 'bg-[#6E6756]'
                }`}
              />
              {recorder.isRecording
                ? 'Recording — speak clearly into your microphone'
                : recorder.hasRecording
                  ? 'Recording captured & ready for analysis'
                  : 'Tap microphone to begin recording'}
            </div>

            {/* Timestamp-Anchored Drift-Free Tabular Timer */}
            <div className="font-editorial text-6xl font-bold tracking-tight text-[#1F1E19] tabular-nums">
              {formatTimer(recorder.recordingDuration)}
            </div>

            {/* 16-bar Waveform */}
            <div className="h-16 flex items-center justify-center gap-1.5 px-4">
              {recorder.waveformBars.map((level, i) => (
                <div
                  key={i}
                  style={{ height: `${Math.max(18, Math.round(level * 100))}%` }}
                  className={`w-2 rounded-full transition-all duration-100 ${
                    recorder.isRecording
                      ? 'bg-[#8C4A3C]'
                      : recorder.hasRecording
                        ? 'bg-[#3E5C45]'
                        : 'bg-[#C9C2B2]'
                  }`}
                />
              ))}
            </div>

            {recorder.permissionError && (
              <div className="w-full max-w-md rounded-2xl bg-[#8E3B2E]/10 border border-[#8E3B2E]/30 p-3 text-xs font-semibold text-[#8E3B2E] flex items-center gap-2 text-left">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{recorder.permissionError}</span>
              </div>
            )}

            {/* Studio Controls */}
            <div className="flex flex-wrap items-center justify-center gap-4 pt-1">
              <button
                onClick={handleToggleRecord}
                disabled={isSubmitting}
                className={`w-20 h-20 rounded-full flex items-center justify-center shadow-lg transition-all cursor-pointer disabled:opacity-50 ${
                  recorder.isRecording
                    ? 'bg-[#8E3B2E] hover:bg-[#7A3126] text-[#F7F5EE] scale-105'
                    : 'bg-[#26241E] hover:bg-[#1F1E19] text-[#F7F5EE]'
                }`}
                title={recorder.isRecording ? 'Stop Recording' : 'Start Recording'}
              >
                {recorder.isRecording ? (
                  <Square className="w-7 h-7 fill-current" />
                ) : (
                  <Mic className="w-8 h-8" />
                )}
              </button>

              {!recorder.isRecording && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*,.webm,.ogg,.wav,.mp4,.m4a,.mp3"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-[#EAE5D9] hover:bg-[#DFD9C9] border border-[#C9C2B2] text-xs font-semibold text-[#1F1E19] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-4 h-4 text-[#6E6756]" />
                    Upload Audio File
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Captured Recording Playback Bar */}
          {recorder.hasRecording && !recorder.isRecording && (
            <div className="rounded-2xl bg-[#EAE5D9] border border-[#C9C2B2] text-[#1F1E19] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  onClick={recorder.playRecording}
                  className="w-10 h-10 rounded-full bg-[#26241E] text-[#F7F5EE] flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label={recorder.isPlaying ? 'Pause recording' : 'Play recording'}
                >
                  {recorder.isPlaying ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4 ml-0.5" />
                  )}
                </button>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#1F1E19] truncate">
                    {recorder.audioFileName || 'Recorded Response'}
                  </p>
                  <p className="text-xs font-medium text-[#4A483F] tabular-nums">
                    Duration: {formatTimer(recorder.recordingDuration)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  onClick={recorder.deleteRecording}
                  disabled={isSubmitting}
                  className="p-2.5 rounded-full bg-[#8E3B2E]/10 hover:bg-[#8E3B2E]/20 border border-[#8E3B2E]/25 text-[#8E3B2E] transition-colors cursor-pointer disabled:opacity-50"
                  title="Discard recording"
                  aria-label="Discard recording"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  onClick={handleSubmit}
                  disabled={isSubmitting || !activePrompt}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#8C4A3C] hover:bg-[#7A3F33] text-[#F7F5EE] text-xs font-bold shadow cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Please wait...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Analyze My Speech with AI</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Stepped Inline Processing Status Card (Reassuring, Non-Jarring High Contrast) */}
          {isSubmitting && (
            <div className="rounded-2xl bg-[#F7F5EE] border border-[#DED9CC] p-5 space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-[#EAE5D9] border border-[#C9C2B2] flex items-center justify-center shrink-0">
                    <Loader2 className="w-4 h-4 text-[#8C4A3C] animate-spin" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#1F1E19]">
                      {analysisStepInfo.label}
                    </p>
                    <p className="text-xs text-[#4A483F] mt-0.5">
                      {analysisStepInfo.detail}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] uppercase tracking-wider font-semibold text-[#6E6756] tabular-nums shrink-0">
                  Step {analysisStepInfo.step} of 3 • {Math.floor(analysisElapsedSec)}s
                </span>
              </div>

              {/* Subtle Stepped Progress Bar */}
              <div className="grid grid-cols-3 gap-2">
                {[1, 2, 3].map((stepNum) => (
                  <div
                    key={stepNum}
                    className={`h-1.5 rounded-full transition-colors duration-300 ${
                      analysisStepInfo.step >= stepNum ? 'bg-[#8C4A3C]' : 'bg-[#DED9CC]'
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-[#6E6756]">
                  Evaluating prompt: “{activePrompt.slice(0, 58)}
                  {activePrompt.length > 58 ? '…' : ''}”
                </span>
                <button
                  type="button"
                  onClick={handleNotifyBackground}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#EAE5D9] hover:bg-[#DFD9C9] border border-[#C9C2B2] text-[#1F1E19] text-xs font-semibold cursor-pointer shrink-0"
                >
                  <Bell className="w-3.5 h-3.5 text-[#6E6756]" />
                  Continue in background
                </button>
              </div>
            </div>
          )}

          {submitError && (
            <div className="rounded-2xl bg-[#8E3B2E]/10 border border-[#8E3B2E]/30 p-4 text-xs font-semibold text-[#8E3B2E]">
              {submitError}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
