import {
  AdminActivityModel,
  AdminDashboardModel,
  AdminStudentSummaryModel,
  AnalysisJobStatus,
  EmailCodeResponse,
  PracticeQuestionsResponse,
  PracticeSessionModel,
  QuestionCategoriesResponse,
  SpeechAnalysisModel,
  StructuredFeedback,
  StudentDashboardModel,
  StudentImportResult,
  UserModel,
} from '../types/models';
import { API_BASE_URL, parseServerTime } from '../utils/constants';

function mapUser(json: any, fallbackToken?: string | null): UserModel {
  return {
    id: json.user_id ?? json.id ?? 0,
    name: json.name ?? '',
    registerNumber: json.register_number ?? null,
    email: json.email ?? null,
    emailVerified: Boolean(json.email_verified),
    mustChangePassword: Boolean(json.must_change_password),
    role: json.role === 'admin' ? 'admin' : 'student',
    token: json.access_token ?? fallbackToken ?? null,
  };
}

function parseStructuredFeedback(raw: unknown): StructuredFeedback | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return null;
    return {
      clarityScore: Number(obj.clarity_score ?? 0),
      relevanceScore:
        obj.relevance_score !== undefined && obj.relevance_score !== null
          ? Number(obj.relevance_score)
          : undefined,
      isOnTopic:
        obj.is_on_topic !== undefined && obj.is_on_topic !== null
          ? Boolean(obj.is_on_topic)
          : undefined,
      relevanceNote:
        typeof obj.relevance_note === 'string' ? obj.relevance_note : undefined,
      frameworkAdherence:
        typeof obj.framework_adherence === 'string' ? obj.framework_adherence : undefined,
      expectedFramework:
        typeof obj.expected_framework === 'string' ? obj.expected_framework : undefined,
      category: typeof obj.category === 'string' ? obj.category : undefined,
      keyElements: Array.isArray(obj.key_elements) ? obj.key_elements.map(String) : undefined,
      pauseCount: Number(obj.pause_count ?? 0),
      hesitationRatio: Number(obj.hesitation_ratio ?? 0),
      activeSpeakingSeconds: Number(obj.active_speaking_seconds ?? 0),
      rmsStability: Number(obj.rms_stability ?? 0),
      pitchStability: Number(obj.pitch_stability ?? 0),
      acousticConfidenceScore: Number(obj.acoustic_confidence_score ?? 0),
      fillerBreakdown:
        obj.filler_breakdown && typeof obj.filler_breakdown === 'object'
          ? obj.filler_breakdown
          : {},
      fillerPositions: Array.isArray(obj.filler_positions) ? obj.filler_positions : [],
      strengths: Array.isArray(obj.strengths) ? obj.strengths.map(String) : [],
      improvements: Array.isArray(obj.improvements) ? obj.improvements.map(String) : [],
      improvedVersion: String(obj.improved_version ?? ''),
    };
  } catch {
    return null;
  }
}

function mapAnalysis(json: any): SpeechAnalysisModel {
  return {
    id: json.id ?? 0,
    practiceSessionId: json.practice_session_id ?? 0,
    fluencyScore: Number(json.fluency_score ?? 0),
    pronunciationScore: Number(json.pronunciation_score ?? 0),
    grammarScore: Number(json.grammar_score ?? 0),
    vocabularyScore: Number(json.vocabulary_score ?? 0),
    confidenceScore: Number(json.confidence_score ?? 0),
    wordsPerMinute: Number(json.words_per_minute ?? 0),
    fillerWordCount: Number(json.filler_word_count ?? 0),
    feedback: json.feedback ?? '',
    structuredFeedback: parseStructuredFeedback(json.feedback_json),
    createdAt: parseServerTime(json.created_at),
  };
}

function mapSession(json: any): PracticeSessionModel {
  return {
    id: json.id ?? json.session_id ?? 0,
    studentId: json.student_id ?? 0,
    prompt: json.prompt ?? '',
    audioPath: json.audio_path ?? null,
    transcript: json.transcript ?? null,
    overallScore:
      json.overall_score !== null && json.overall_score !== undefined
        ? Number(json.overall_score)
        : null,
    createdAt: parseServerTime(json.created_at) ?? new Date(),
    analysis: json.analysis ? mapAnalysis(json.analysis) : null,
  };
}

class ApiService {
  public onUnauthorized: (() => void) | null = null;

  private headers(token?: string | null, json = true): HeadersInit {
    const h: Record<string, string> = { Accept: 'application/json' };
    if (json) h['Content-Type'] = 'application/json';
    if (token) h['Authorization'] = `Bearer ${token}`;
    return h;
  }

  private async parseResponse(res: Response, fallbackError: string, hasToken = false) {
    if (hasToken && res.status === 401) {
      this.onUnauthorized?.();
      throw new Error('Your session has expired. Please sign in again.');
    }
    let data: any = null;
    try {
      data = await res.json();
    } catch {
      throw new Error(
        `The server is busy right now (error ${res.status}). Please try again in a minute.`
      );
    }
    if (!res.ok) {
      const detail = data?.detail;
      throw new Error(typeof detail === 'string' ? detail : fallbackError);
    }
    return data;
  }

  // --- Auth ---

  async login(username: string, password: string): Promise<UserModel> {
    const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: this.headers(null),
      body: JSON.stringify({ username: username.trim(), password }),
    });
    const data = await this.parseResponse(
      res,
      'Invalid email/register number or password.',
      false
    );
    return mapUser(data);
  }

  async register(params: {
    name: string;
    email: string;
    password: string;
    registerNumber?: string;
    verificationCode?: string;
  }): Promise<UserModel> {
    const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: this.headers(null),
      body: JSON.stringify({
        name: params.name.trim(),
        email: params.email.trim().toLowerCase(),
        password: params.password,
        register_number: params.registerNumber?.trim() || undefined,
        verification_code: params.verificationCode?.trim() || undefined,
      }),
    });
    const data = await this.parseResponse(
      res,
      'Could not create account. Please try again.',
      false
    );
    return mapUser(data);
  }

  async sendVerificationCode(
    email: string,
    purpose: 'verify_email' | 'reset_password' = 'verify_email',
    token?: string | null
  ): Promise<EmailCodeResponse> {
    const res = await fetch(`${API_BASE_URL}/api/auth/send-verification`, {
      method: 'POST',
      headers: this.headers(token ?? null),
      body: JSON.stringify({ email: email.trim().toLowerCase(), purpose }),
    });
    const data = await this.parseResponse(
      res,
      'Could not send verification code. Please try again.',
      Boolean(token)
    );
    return { message: data.message, devCode: data.dev_code };
  }

  async verifyPublicCode(
    email: string,
    code: string,
    purpose: 'verify_email' | 'reset_password' = 'verify_email',
    token?: string | null
  ): Promise<string> {
    const res = await fetch(`${API_BASE_URL}/api/auth/verify-code`, {
      method: 'POST',
      headers: this.headers(token ?? null),
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        code: code.trim(),
        purpose,
      }),
    });
    const data = await this.parseResponse(
      res,
      'Could not verify code. Please try again.',
      Boolean(token)
    );
    return data.message;
  }

  async getMe(token: string): Promise<UserModel> {
    const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
      headers: this.headers(token),
    });
    const data = await this.parseResponse(res, 'Could not load profile.', true);
    return mapUser(data, token);
  }

  async forgotPassword(username: string): Promise<EmailCodeResponse> {
    const res = await fetch(`${API_BASE_URL}/api/auth/forgot-password`, {
      method: 'POST',
      headers: this.headers(null),
      body: JSON.stringify({ username: username.trim() }),
    });
    const data = await this.parseResponse(
      res,
      'Could not send the reset code. Please try again.',
      false
    );
    return { message: data.message, devCode: data.dev_code };
  }

  async resetPassword(username: string, code: string, newPassword: string): Promise<string> {
    const res = await fetch(`${API_BASE_URL}/api/auth/reset-password`, {
      method: 'POST',
      headers: this.headers(null),
      body: JSON.stringify({
        username: username.trim(),
        code: code.trim(),
        new_password: newPassword,
      }),
    });
    const data = await this.parseResponse(
      res,
      'Could not reset the password. Please try again.',
      false
    );
    return data.message;
  }

  async sendEmailCode(email: string, token: string): Promise<EmailCodeResponse> {
    const res = await fetch(`${API_BASE_URL}/api/auth/email/send-code`, {
      method: 'POST',
      headers: this.headers(token),
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    });
    const data = await this.parseResponse(
      res,
      'Could not send the verification code. Please try again.',
      true
    );
    return { message: data.message, devCode: data.dev_code };
  }

  async verifyEmail(code: string, token: string): Promise<UserModel> {
    const res = await fetch(`${API_BASE_URL}/api/auth/email/verify`, {
      method: 'POST',
      headers: this.headers(token),
      body: JSON.stringify({ code: code.trim() }),
    });
    const data = await this.parseResponse(
      res,
      'Could not verify the code. Please try again.',
      true
    );
    return mapUser(data, token);
  }

  async setPassword(newPassword: string, token: string): Promise<UserModel> {
    const res = await fetch(`${API_BASE_URL}/api/auth/set-password`, {
      method: 'POST',
      headers: this.headers(token),
      body: JSON.stringify({ new_password: newPassword }),
    });
    const data = await this.parseResponse(
      res,
      'Could not save the new password. Please try again.',
      true
    );
    return mapUser(data);
  }

  async getQuestionCategories(
    token: string,
    externalSignal?: AbortSignal
  ): Promise<QuestionCategoriesResponse> {
    const res = await fetch(`${API_BASE_URL}/api/questions/categories`, {
      headers: this.headers(token),
      signal: externalSignal,
    });
    const data = await this.parseResponse(
      res,
      'Could not load question categories. Please try again.',
      true
    );
    return {
      categories: Array.isArray(data.categories) ? data.categories.map(String) : [],
      difficulties: Array.isArray(data.difficulties) ? data.difficulties.map(String) : [],
      countsByCategory:
        data.counts_by_category && typeof data.counts_by_category === 'object'
          ? data.counts_by_category
          : {},
    };
  }

  async getPracticeQuestions(
    topic: string,
    count: number,
    token: string,
    refresh = false,
    externalSignal?: AbortSignal,
    difficulty?: string,
    excludeId?: number
  ): Promise<PracticeQuestionsResponse> {
    const params = new URLSearchParams({
      category: topic.trim(),
      topic: topic.trim(),
      count: String(count),
      refresh: refresh ? 'true' : 'false',
    });
    if (difficulty && difficulty !== 'All') {
      params.set('difficulty', difficulty);
    }
    if (excludeId !== undefined && excludeId > 0) {
      params.set('exclude_id', String(excludeId));
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 30000);
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }
    try {
      const res = await fetch(`${API_BASE_URL}/api/questions/practice?${params.toString()}`, {
        headers: this.headers(token),
        signal: controller.signal,
      });
      const data = await this.parseResponse(
        res,
        'Could not load practice questions. Please try again.',
        true
      );
      return {
        category: data.category ?? data.topic ?? topic,
        topic: data.topic ?? data.category ?? topic,
        focusNote: data.focus_note ?? '',
        unseenRemaining: Number(data.unseen_remaining ?? 0),
        questions: Array.isArray(data.questions)
          ? data.questions.map((q: any) => ({
              id: q.id ?? 0,
              category: q.category ?? q.topic ?? topic,
              topic: q.topic ?? q.category ?? topic,
              subtopic: q.subtopic ?? '',
              promptText: q.prompt_text ?? '',
              difficulty: q.difficulty ?? 'Intermediate',
              expectedFramework: q.expected_framework ?? 'STAR',
              keyElements: Array.isArray(q.key_elements) ? q.key_elements.map(String) : [],
              source: q.source ?? 'bank',
              createdAt: parseServerTime(q.created_at),
            }))
          : [],
      };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        if (externalSignal?.aborted) {
          throw err;
        }
        throw new Error(
          'Question generation timed out after 30 seconds. Please retry or enter a custom prompt.'
        );
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }

  // --- Audio Upload & Async Analysis ---

  async startAnalysis(params: {
    audioBlob: Blob;
    filename: string;
    prompt: string;
    durationSec: number;
    token: string;
    questionId?: number;
    questionText?: string;
    signal?: AbortSignal;
  }): Promise<number> {
    const form = new FormData();
    form.append('audio', params.audioBlob, params.filename);
    form.append('prompt', params.prompt);
    form.append('question_text', params.questionText ?? params.prompt);
    form.append('duration', params.durationSec.toFixed(1));
    if (params.questionId !== undefined && params.questionId > 0) {
      form.append('question_id', String(params.questionId));
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 60000);
    const onExternalAbort = () => controller.abort();
    if (params.signal) {
      if (params.signal.aborted) controller.abort();
      else params.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    try {
      const res = await fetch(`${API_BASE_URL}/api/audio/analyze-async`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${params.token}` },
        body: form,
        signal: controller.signal,
      });
      const data = await this.parseResponse(
        res,
        'Could not upload your recording. Please retry.',
        true
      );
      return Number(data.job_id);
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        if (params.signal?.aborted) throw err;
        throw new Error('Audio upload and analysis timed out after 60 seconds. Please retry.');
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
      params.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  async getAnalysisJob(jobId: number, token: string): Promise<AnalysisJobStatus> {
    const res = await fetch(`${API_BASE_URL}/api/audio/jobs/${jobId}`, {
      headers: this.headers(token),
    });
    const data = await this.parseResponse(res, 'Could not check the analysis.', true);
    return {
      jobId: Number(data.job_id),
      status: data.status,
      error: data.error ?? null,
      sessionId: data.session_id ?? null,
    };
  }

  // --- Student Data ---

  async getStudentDashboard(token: string): Promise<StudentDashboardModel> {
    const res = await fetch(`${API_BASE_URL}/api/history/dashboard/me`, {
      headers: this.headers(token),
    });
    const data = await this.parseResponse(res, 'Could not load student dashboard.', true);
    return {
      studentId: data.student_id ?? 0,
      studentName: data.student_name ?? 'Student',
      studentEmail: data.student_email ?? '',
      overallPerformance: Number(data.overall_performance ?? 0),
      practiceSessionsCount: Number(data.practice_sessions_count ?? 0),
      recentScore:
        data.recent_score !== null && data.recent_score !== undefined
          ? Number(data.recent_score)
          : null,
      recentSessions: Array.isArray(data.recent_sessions)
        ? data.recent_sessions.map(mapSession)
        : [],
    };
  }

  async getStudentHistory(studentId: number, token: string): Promise<PracticeSessionModel[]> {
    const res = await fetch(`${API_BASE_URL}/api/history/student/${studentId}`, {
      headers: this.headers(token),
    });
    const data = await this.parseResponse(res, 'Could not load practice history.', true);
    return Array.isArray(data) ? data.map(mapSession) : [];
  }

  async getSessionDetail(
    sessionId: number,
    token: string,
    signal?: AbortSignal
  ): Promise<PracticeSessionModel> {
    const res = await fetch(`${API_BASE_URL}/api/history/${sessionId}`, {
      headers: this.headers(token),
      signal,
    });
    const data = await this.parseResponse(res, 'Could not load session details.', true);
    return mapSession(data);
  }

  // --- Admin ---

  async getAdminDashboard(token: string): Promise<AdminDashboardModel> {
    const res = await fetch(`${API_BASE_URL}/api/admin/dashboard`, {
      headers: this.headers(token),
    });
    const data = await this.parseResponse(res, 'Could not load admin dashboard.', true);
    const activities: AdminActivityModel[] = Array.isArray(data.recent_activity)
      ? data.recent_activity.map((item: any) => ({
          sessionId: item.session_id ?? 0,
          studentId: item.student_id ?? 0,
          studentName: item.student_name ?? 'Student',
          prompt: item.prompt ?? '',
          overallScore: Number(item.overall_score ?? 0),
          createdAt: parseServerTime(item.created_at) ?? new Date(),
        }))
      : [];

    return {
      totalStudents: Number(data.total_students ?? 0),
      activatedStudents: Number(data.activated_students ?? 0),
      totalPracticeSessions: Number(data.total_practice_sessions ?? 0),
      averagePerformance: Number(data.average_performance ?? 0),
      recentActivity: activities,
    };
  }

  async getAdminStudents(token: string): Promise<AdminStudentSummaryModel[]> {
    const res = await fetch(`${API_BASE_URL}/api/admin/students`, {
      headers: this.headers(token),
    });
    const data = await this.parseResponse(res, 'Could not load students list.', true);
    if (!Array.isArray(data)) return [];
    return data.map((item: any) => ({
      id: item.id ?? 0,
      name: item.name ?? '',
      registerNumber: item.register_number ?? null,
      email: item.email ?? null,
      activated: Boolean(item.activated),
      sessionsCount: Number(item.sessions_count ?? 0),
      averageScore: Number(item.average_score ?? 0),
      lastPracticeAt: parseServerTime(item.last_practice_at),
      skillAverages: Object.fromEntries(
        Object.entries(item.skill_averages || {}).map(([k, v]) => [k, Number(v)])
      ),
    }));
  }

  async adminResetStudentLogin(studentId: number, token: string): Promise<string> {
    const res = await fetch(`${API_BASE_URL}/api/admin/students/${studentId}/reset-login`, {
      method: 'POST',
      headers: this.headers(token),
      body: JSON.stringify({}),
    });
    const data = await this.parseResponse(
      res,
      'Could not reset the login. Please try again.',
      true
    );
    return data.message;
  }

  async adminImportStudents(
    students: { register_number: string; name: string }[],
    token: string
  ): Promise<StudentImportResult> {
    const res = await fetch(`${API_BASE_URL}/api/admin/students/import`, {
      method: 'POST',
      headers: this.headers(token),
      body: JSON.stringify({ students }),
    });
    const data = await this.parseResponse(res, 'Could not import students.', true);
    return {
      created: Number(data.created ?? 0),
      skippedExisting: Array.isArray(data.skipped_existing) ? data.skipped_existing : [],
    };
  }
}

export const apiService = new ApiService();

