import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  AdminStudentSummaryModel,
  PracticeSessionModel,
  needsAccountSetup,
} from '../types/models';
import { ProtectedRoute } from '../components/ProtectedRoute';
import { NotificationOverlays } from '../components/NotificationOverlays';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { AccountSetupScreen } from '../screens/auth/AccountSetupScreen';
import { ForgotPasswordScreen } from '../screens/auth/ForgotPasswordScreen';
import {
  StudentDashboardScreen,
  StudentTab,
} from '../screens/student/StudentDashboardScreen';
import { PracticeScreen } from '../screens/student/PracticeScreen';
import { AnalysisResultScreen } from '../screens/student/AnalysisResultScreen';
import { SessionDetailScreen } from '../screens/student/SessionDetailScreen';
import { ChangeEmailScreen } from '../screens/student/ChangeEmailScreen';
import { AdminDashboardScreen } from '../screens/admin/AdminDashboardScreen';
import { AdminStudentDetailScreen } from '../screens/admin/AdminStudentDetailScreen';

type OverlayRoute =
  | { name: 'none' }
  | { name: 'forgotPassword'; initialUsername: string }
  | { name: 'practice'; initialPrompt?: string }
  | { name: 'analysisResult'; session: PracticeSessionModel }
  | {
      name: 'sessionDetail';
      sessionId: number;
      isAdminView?: boolean;
      returnStudent?: AdminStudentSummaryModel;
    }
  | { name: 'changeEmail' }
  | { name: 'adminStudentDetail'; student: AdminStudentSummaryModel };

export const AppRouter: React.FC = () => {
  const { currentUser, isAuthenticated, isAdmin, isInitializing } = useAuth();

  const [studentTab, setStudentTab] = useState<StudentTab>('dashboard');
  const [overlay, setOverlay] = useState<OverlayRoute>({ name: 'none' });
  const [prefilledLoginUsername, setPrefilledLoginUsername] = useState('');
  const [adminReloadKey, setAdminReloadKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => setToast(msg), []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!isAuthenticated) {
      setStudentTab('dashboard');
      setOverlay((prev) =>
        prev.name === 'forgotPassword' ? prev : { name: 'none' }
      );
    }
  }, [isAuthenticated]);

  // Sync URL path cleanly with role/portal state
  useEffect(() => {
    if (isInitializing) return;
    let targetPath = '/login';
    if (overlay.name === 'forgotPassword') {
      targetPath = '/forgot-password';
    } else if (isAuthenticated) {
      if (isAdmin) {
        targetPath =
          overlay.name === 'adminStudentDetail'
            ? `/admin/students/${overlay.student.id}`
            : overlay.name === 'sessionDetail'
              ? `/admin/sessions/${overlay.sessionId}`
              : '/admin';
      } else if (needsAccountSetup(currentUser)) {
        targetPath = '/setup';
      } else {
        targetPath =
          overlay.name === 'practice'
            ? '/student/practice'
            : overlay.name === 'changeEmail'
              ? '/student/change-email'
              : overlay.name === 'sessionDetail'
                ? `/student/sessions/${overlay.sessionId}`
                : overlay.name === 'analysisResult'
                  ? `/student/sessions/${overlay.session.id}`
                  : studentTab === 'dashboard'
                    ? '/student'
                    : `/student/${studentTab}`;
      }
    }
    if (window.location.pathname !== targetPath) {
      window.history.replaceState(null, '', targetPath);
    }
  }, [isInitializing, isAuthenticated, isAdmin, currentUser, overlay, studentTab]);

  if (isInitializing) {
    return (
      <div className="min-h-screen bg-editorial-olive flex items-center justify-center">
        <div className="w-9 h-9 border-3 border-[#26241E]/20 border-t-[#26241E] rounded-full animate-spin" />
      </div>
    );
  }

  const loginElement = (
    <LoginScreen
      prefilledUsername={prefilledLoginUsername}
      onOpenForgotPassword={(initialUsername) =>
        setOverlay({ name: 'forgotPassword', initialUsername })
      }
    />
  );

  const renderAdminPortal = () => {
    if (overlay.name === 'sessionDetail') {
      const returnStudent = overlay.returnStudent;
      return (
        <SessionDetailScreen
          sessionId={overlay.sessionId}
          isAdminView
          onBack={() =>
            setOverlay(
              returnStudent
                ? { name: 'adminStudentDetail', student: returnStudent }
                : { name: 'none' }
            )
          }
        />
      );
    }
    if (overlay.name === 'adminStudentDetail') {
      const currentStudent = overlay.student;
      return (
        <AdminStudentDetailScreen
          student={currentStudent}
          onBack={(changed) => {
            if (changed) setAdminReloadKey((k) => k + 1);
            setOverlay({ name: 'none' });
          }}
          onOpenSession={(sessionId) =>
            setOverlay({
              name: 'sessionDetail',
              sessionId,
              isAdminView: true,
              returnStudent: currentStudent,
            })
          }
          onNotify={showToast}
        />
      );
    }
    return (
      <AdminDashboardScreen
        reloadKey={adminReloadKey}
        onSelectStudent={(student) =>
          setOverlay({ name: 'adminStudentDetail', student })
        }
        onOpenSession={(sessionId) =>
          setOverlay({ name: 'sessionDetail', sessionId, isAdminView: true })
        }
        onNotify={showToast}
      />
    );
  };

  const renderStudentPortal = () => {
    if (overlay.name === 'practice') {
      return (
        <PracticeScreen
          initialPrompt={overlay.initialPrompt}
          onBack={() => setOverlay({ name: 'none' })}
          onAnalysisComplete={(session) =>
            setOverlay({ name: 'analysisResult', session })
          }
        />
      );
    }
    if (overlay.name === 'analysisResult') {
      return (
        <AnalysisResultScreen
          session={overlay.session}
          onBack={() => setOverlay({ name: 'none' })}
          onPracticeAnother={() => setOverlay({ name: 'practice' })}
        />
      );
    }
    if (overlay.name === 'sessionDetail') {
      return (
        <SessionDetailScreen
          sessionId={overlay.sessionId}
          onBack={() => setOverlay({ name: 'none' })}
          onPracticeAnother={() => setOverlay({ name: 'practice' })}
        />
      );
    }
    if (overlay.name === 'changeEmail') {
      return (
        <ChangeEmailScreen
          onBack={(toastMessage) => {
            if (toastMessage) showToast(toastMessage);
            setOverlay({ name: 'none' });
          }}
        />
      );
    }
    return (
      <StudentDashboardScreen
        activeTab={studentTab}
        onChangeTab={setStudentTab}
        onStartPractice={() => setOverlay({ name: 'practice' })}
        onOpenSession={(sessionId) =>
          setOverlay({ name: 'sessionDetail', sessionId })
        }
        onOpenChangeEmail={() => setOverlay({ name: 'changeEmail' })}
        onOpenChangePassword={(loginId) =>
          setOverlay({ name: 'forgotPassword', initialUsername: loginId })
        }
      />
    );
  };

  let view: React.ReactNode;
  if (overlay.name === 'forgotPassword') {
    view = (
      <ForgotPasswordScreen
        initialUsername={overlay.initialUsername}
        onBack={(returnedUsername, toastMessage) => {
          if (returnedUsername) setPrefilledLoginUsername(returnedUsername);
          if (toastMessage) showToast(toastMessage);
          setOverlay({ name: 'none' });
        }}
      />
    );
  } else if (!isAuthenticated) {
    view = loginElement;
  } else if (isAdmin) {
    view = (
      <ProtectedRoute
        allowedRoles={['admin']}
        requireSetupComplete={false}
        fallbackUnauthenticated={loginElement}
        fallbackWrongRole={renderStudentPortal()}
      >
        {renderAdminPortal()}
      </ProtectedRoute>
    );
  } else {
    view = (
      <ProtectedRoute
        allowedRoles={['student']}
        requireSetupComplete
        fallbackUnauthenticated={loginElement}
        fallbackNeedsSetup={<AccountSetupScreen />}
        fallbackWrongRole={renderAdminPortal()}
      >
        {renderStudentPortal()}
      </ProtectedRoute>
    );
  }

  return (
    <>
      {view}
      <NotificationOverlays
        isAuthenticated={isAuthenticated}
        toast={toast}
        onDismissToast={() => setToast(null)}
        onOpenSession={(sessionId) => setOverlay({ name: 'sessionDetail', sessionId })}
      />
    </>
  );
};

