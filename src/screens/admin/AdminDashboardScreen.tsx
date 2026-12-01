import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Users,
  CheckCircle2,
  Mic,
  Award,
  Search,
  UserPlus,
  RefreshCw,
  LogOut,
  ChevronRight,
  X,
  Shield,
  LayoutDashboard,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiService } from '../../services/apiService';
import {
  AdminDashboardModel,
  AdminStudentSummaryModel,
  getWeakestSkill,
} from '../../types/models';
import { formatShortDateTime } from '../../utils/constants';
import { ScoreBadge } from '../../components/ScoreBadge';

interface AdminDashboardScreenProps {
  onSelectStudent: (student: AdminStudentSummaryModel) => void;
  onOpenSession: (sessionId: number) => void;
  reloadKey: number;
  onNotify: (msg: string) => void;
}

export const AdminDashboardScreen: React.FC<AdminDashboardScreenProps> = ({
  onSelectStudent,
  onOpenSession,
  reloadKey,
  onNotify,
}) => {
  const { currentUser, logout } = useAuth();
  const token = currentUser?.token ?? null;

  const [tab, setTab] = useState<'overview' | 'students'>('overview');
  const [dashboard, setDashboard] = useState<AdminDashboardModel | null>(null);
  const [students, setStudents] = useState<AdminStudentSummaryModel[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'activated' | 'pending'>('all');

  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [dashData, studentList] = await Promise.all([
        apiService.getAdminDashboard(token),
        apiService.getAdminStudents(token),
      ]);
      setDashboard(dashData);
      setStudents(studentList);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadData();
  }, [loadData, reloadKey]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (statusFilter === 'activated' && !s.activated) return false;
      if (statusFilter === 'pending' && s.activated) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.registerNumber ?? '').toLowerCase().includes(q) ||
        (s.email ?? '').toLowerCase().includes(q)
      );
    });
  }, [students, searchQuery, statusFilter]);

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setImportError(null);

    const lines = importText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    const parsed: { register_number: string; name: string }[] = [];
    for (const line of lines) {
      const parts = line.split(/[,\t;]+/).map((p) => p.trim());
      if (parts.length < 2 || !parts[0] || !parts[1]) {
        setImportError(`Invalid line format: "${line}". Expected: REGISTER_NUMBER, Full Name`);
        return;
      }
      parsed.push({ register_number: parts[0], name: parts.slice(1).join(' ') });
    }

    if (parsed.length === 0) {
      setImportError('Enter at least one student row (REGISTER_NUMBER, Full Name).');
      return;
    }

    setIsImporting(true);
    try {
      const result = await apiService.adminImportStudents(parsed, token);
      onNotify(
        `Imported ${result.created} student(s)${
          result.skippedExisting.length > 0
            ? ` (${result.skippedExisting.length} existing skipped)`
            : ''
        }.`
      );
      setImportText('');
      setShowImportModal(false);
      await loadData();
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="min-h-screen bg-editorial-admin text-[#F7F1EB] flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#1B171D]/80 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[#DFB883] text-[#221A13] flex items-center justify-center shadow-sm shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <span className="font-editorial text-2xl font-semibold text-[#FAF3EC] block leading-none">
                VoiceIQ Console
              </span>
              <span className="text-[11px] text-[#DFB883]/85 tracking-wide truncate block mt-0.5">
                Administrator • {currentUser?.name || 'Admin'}
              </span>
            </div>
          </div>

          <nav className="flex items-center gap-1.5 bg-[#2A242D] border border-white/10 rounded-2xl p-1">
            <button
              onClick={() => setTab('overview')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                tab === 'overview'
                  ? 'bg-[#DFB883] text-[#221A13]'
                  : 'text-[#DCD1C7] hover:text-white'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              Overview
            </button>
            <button
              onClick={() => setTab('students')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                tab === 'students'
                  ? 'bg-[#DFB883] text-[#221A13]'
                  : 'text-[#DCD1C7] hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Roster ({students.length})
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowImportModal(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#DFB883] hover:bg-[#E7C699] text-[#221A13] text-xs font-bold shadow cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Import Roster
            </button>
            <button
              onClick={loadData}
              disabled={isLoading}
              title="Refresh"
              className="p-2 rounded-full border border-white/15 bg-white/5 hover:bg-white/15 text-[#E8DDD3] cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={logout}
              title="Sign Out"
              className="p-2 rounded-full border border-white/15 bg-white/5 hover:bg-white/15 text-[#E8DDD3] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
        {errorMessage && (
          <div className="rounded-2xl bg-[#4E1E24]/80 border border-[#E6A998]/30 p-4 text-xs text-[#FDE8D7] flex items-center justify-between">
            <span>{errorMessage}</span>
            <button
              onClick={loadData}
              className="px-4 py-1.5 rounded-full bg-[#FAF3EC] text-[#221A13] font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Overview KPI Grid */}
        {dashboard && (
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-[24px] bg-[#262128]/90 border border-white/10 p-5 space-y-2">
              <div className="flex items-center justify-between text-[#C9BEB4]">
                <span className="text-[11px] uppercase tracking-[0.16em] font-semibold">
                  Total Students
                </span>
                <Users className="w-4 h-4 text-[#DFB883]" />
              </div>
              <p className="font-editorial text-4xl font-semibold text-[#FAF3EC]">
                {dashboard.totalStudents}
              </p>
            </div>

            <div className="rounded-[24px] bg-[#262128]/90 border border-white/10 p-5 space-y-2">
              <div className="flex items-center justify-between text-[#C9BEB4]">
                <span className="text-[11px] uppercase tracking-[0.16em] font-semibold">
                  Activated
                </span>
                <CheckCircle2 className="w-4 h-4 text-[#DFB883]" />
              </div>
              <p className="font-editorial text-4xl font-semibold text-[#FAF3EC]">
                {dashboard.activatedStudents}
              </p>
            </div>

            <div className="rounded-[24px] bg-[#262128]/90 border border-white/10 p-5 space-y-2">
              <div className="flex items-center justify-between text-[#C9BEB4]">
                <span className="text-[11px] uppercase tracking-[0.16em] font-semibold">
                  Practice Sessions
                </span>
                <Mic className="w-4 h-4 text-[#DFB883]" />
              </div>
              <p className="font-editorial text-4xl font-semibold text-[#FAF3EC]">
                {dashboard.totalPracticeSessions}
              </p>
            </div>

            <div className="rounded-[24px] bg-[#262128]/90 border border-white/10 p-5 space-y-2">
              <div className="flex items-center justify-between text-[#C9BEB4]">
                <span className="text-[11px] uppercase tracking-[0.16em] font-semibold">
                  Cohort Average
                </span>
                <Award className="w-4 h-4 text-[#DFB883]" />
              </div>
              <p className="font-editorial text-4xl font-semibold text-[#DFB883]">
                {Math.round(dashboard.averagePerformance)}
              </p>
            </div>
          </section>
        )}

        {tab === 'overview' && dashboard && (
          <section className="rounded-[28px] bg-[#262128]/90 border border-white/10 p-6 sm:p-7 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-editorial text-3xl font-medium text-[#FAF3EC]">
                  Recent Cohort Activity
                </h2>
                <p className="text-xs text-[#C9BEB4]">
                  Click any recording to review verbatim transcript and coaching output
                </p>
              </div>
              <button
                onClick={() => setTab('students')}
                className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-[#FAF3EC] cursor-pointer"
              >
                View All Students
              </button>
            </div>

            {dashboard.recentActivity.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-[#C9BEB4]">
                No speaking activity recorded yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {dashboard.recentActivity.map((item) => (
                  <button
                    key={item.sessionId}
                    onClick={() => onOpenSession(item.sessionId)}
                    className="w-full text-left rounded-2xl bg-[#FAF3EC] hover:bg-white text-[#241E22] p-4 flex items-center gap-4 transition-all cursor-pointer group"
                  >
                    <ScoreBadge
                      score={item.overallScore}
                      size={48}
                      showLabel={false}
                      tone="olive"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#6E4948] uppercase tracking-wider">
                          {item.studentName}
                        </span>
                        <span className="text-[11px] text-[#7D706A]">
                          • {formatShortDateTime(item.createdAt)}
                        </span>
                      </div>
                      <p className="font-editorial text-xl font-semibold text-[#221A1D] truncate mt-0.5">
                        {item.prompt || 'Open Speaking Practice'}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#7D706A] group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'students' && (
          <section className="rounded-[28px] bg-[#262128]/90 border border-white/10 p-6 sm:p-7 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-editorial text-3xl font-medium text-[#FAF3EC]">
                  Student Roster
                </h2>
                <p className="text-xs text-[#C9BEB4]">
                  Inspect student skill averages, history, or reset activation credentials
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#7D706A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name, reg #, email..."
                    className="pl-10 pr-4 py-2 rounded-full bg-[#FAF3EC] text-[#221A1D] placeholder:text-[#7D706A] text-xs font-medium focus:outline-none w-56"
                  />
                </div>

                {(['all', 'activated', 'pending'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setStatusFilter(f)}
                    className={`px-3.5 py-2 rounded-full text-xs font-semibold capitalize cursor-pointer ${
                      statusFilter === f
                        ? 'bg-[#DFB883] text-[#221A13]'
                        : 'bg-white/10 hover:bg-white/15 text-[#E8DDD3]'
                    }`}
                  >
                    {f}
                  </button>
                ))}

                <button
                  onClick={() => setShowImportModal(true)}
                  className="sm:hidden inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#DFB883] text-[#221A13] text-xs font-bold cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Import
                </button>
              </div>
            </div>

            {filteredStudents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-[#C9BEB4]">
                No students match your filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredStudents.map((student) => {
                  const weakest = getWeakestSkill(student);
                  return (
                    <button
                      key={student.id}
                      onClick={() => onSelectStudent(student)}
                      className="text-left rounded-2xl bg-[#FAF3EC] hover:bg-white text-[#241E22] p-4 flex items-center gap-4 transition-all cursor-pointer group"
                    >
                      <ScoreBadge
                        score={student.averageScore}
                        size={52}
                        showLabel={false}
                        tone="olive"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="font-editorial text-2xl font-semibold text-[#221A1D] truncate">
                            {student.name}
                          </h3>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              student.activated
                                ? 'bg-[#3F593C]/15 text-[#3F593C]'
                                : 'bg-[#8F6027]/15 text-[#8F6027]'
                            }`}
                          >
                            {student.activated ? 'Active' : 'Setup Needed'}
                          </span>
                        </div>
                        <p className="text-xs text-[#6E635D] truncate">
                          {student.registerNumber || student.email || 'No ID'}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#7D706A] mt-1 font-medium">
                          <span>{student.sessionsCount} sessions</span>
                          {weakest && <span>Focus: {weakest.key}</span>}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#7D706A] group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Import Roster Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="rounded-[28px] bg-[#262128] border border-white/15 max-w-lg w-full p-6 sm:p-7 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-3xl font-medium text-[#FAF3EC]">
                Import Student Roster
              </h3>
              <button
                onClick={() => setShowImportModal(false)}
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-[#E8DDD3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#C9BEB4] leading-relaxed">
              Enter one student per line as{' '}
              <code className="px-1.5 py-0.5 rounded bg-white/10 text-[#DFB883]">
                REGISTER_NUMBER, Full Name
              </code>
              . First-time students activate their account on initial sign-in.
            </p>
            {importError && (
              <div className="rounded-xl bg-[#4E1E24]/80 border border-[#E6A998]/30 p-3 text-xs text-[#FDE8D7]">
                {importError}
              </div>
            )}
            <form onSubmit={handleImportSubmit} className="space-y-4">
              <textarea
                rows={6}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={'REG2026001, Aisha Patel\nREG2026002, Marcus Lee'}
                className="w-full rounded-2xl bg-[#FAF3EC] text-[#221A1D] placeholder:text-[#8A8075] p-4 text-xs font-mono focus:outline-none"
              />
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-[#E8DDD3] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isImporting}
                  className="px-6 py-2.5 rounded-full bg-[#DFB883] hover:bg-[#E7C699] text-[#221A13] text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {isImporting ? 'Importing...' : 'Import Students'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
