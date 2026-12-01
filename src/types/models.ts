export interface UserModel {
  id: number;
  name: string;
  registerNumber: string | null;
  email: string | null;
  emailVerified: boolean;
  mustChangePassword: boolean;
  role: 'student' | 'admin';
  token: string | null;
}

export interface FillerPosition {
  filler: string;
  text: string;
  start: number;
  end: number;
}

export interface StructuredFeedback {
  clarityScore: number;
  relevanceScore?: number;
  isOnTopic?: boolean;
  relevanceNote?: string;
  frameworkAdherence?: string;
  expectedFramework?: string;
  category?: string;
  keyElements?: string[];
  pauseCount: number;
  hesitationRatio: number;
  activeSpeakingSeconds: number;
  rmsStability: number;
  pitchStability: number;
  acousticConfidenceScore: number;
  fillerBreakdown: Record<string, number>;
  fillerPositions: FillerPosition[];
  strengths: string[];
  improvements: string[];
  improvedVersion: string;
}

export interface SpeechAnalysisModel {
  id: number;
  practiceSessionId: number;
  fluencyScore: number;
  pronunciationScore: number;
  grammarScore: number;
  vocabularyScore: number;
  confidenceScore: number;
  wordsPerMinute: number;
  fillerWordCount: number;
  feedback: string;
  structuredFeedback: StructuredFeedback | null;
  createdAt: Date | null;
}

export interface PracticeSessionModel {
  id: number;
  studentId: number;
  prompt: string;
  audioPath: string | null;
  transcript: string | null;
  overallScore: number | null;
  createdAt: Date;
  analysis: SpeechAnalysisModel | null;
}

export interface StudentDashboardModel {
  studentId: number;
  studentName: string;
  studentEmail: string;
  overallPerformance: number;
  practiceSessionsCount: number;
  recentScore: number | null;
  recentSessions: PracticeSessionModel[];
}

export interface AdminActivityModel {
  sessionId: number;
  studentId: number;
  studentName: string;
  prompt: string;
  overallScore: number;
  createdAt: Date;
}

export interface AdminDashboardModel {
  totalStudents: number;
  activatedStudents: number;
  totalPracticeSessions: number;
  averagePerformance: number;
  recentActivity: AdminActivityModel[];
}

export interface AdminStudentSummaryModel {
  id: number;
  name: string;
  registerNumber: string | null;
  email: string | null;
  activated: boolean;
  sessionsCount: number;
  averageScore: number;
  lastPracticeAt: Date | null;
  skillAverages: Record<string, number>;
}

export interface AnalysisJobStatus {
  jobId: number;
  status: 'processing' | 'done' | 'failed';
  error: string | null;
  sessionId: number | null;
}

export interface EmailCodeResponse {
  message: string;
  devCode?: string;
}

export interface StudentImportResult {
  created: number;
  skippedExisting: string[];
}

export interface PracticeQuestionItem {
  id: number;
  category: string;
  topic: string;
  subtopic: string;
  promptText: string;
  difficulty: string;
  expectedFramework: string;
  keyElements: string[];
  source: string;
  createdAt: Date | null;
}

export interface PracticeQuestionsResponse {
  category: string;
  topic: string;
  focusNote: string;
  unseenRemaining: number;
  questions: PracticeQuestionItem[];
}

export interface QuestionCategoriesResponse {
  categories: string[];
  difficulties: string[];
  countsByCategory: Record<string, number>;
}

export function needsAccountSetup(user: UserModel | null): boolean {
  if (!user) return false;
  return user.role !== 'admin' && (!user.emailVerified || user.mustChangePassword);
}

export function getLoginId(user: UserModel | null): string {
  if (!user) return '';
  return user.registerNumber || user.email || '';
}

export function getWeakestSkill(
  student: AdminStudentSummaryModel
): { key: string; value: number } | null {
  const entries = Object.entries(student.skillAverages || {});
  if (student.sessionsCount === 0 || entries.length === 0) return null;
  return entries.reduce(
    (min, [k, v]) => (v <= min.value ? { key: k, value: v } : min),
    { key: entries[0][0], value: entries[0][1] }
  );
}

