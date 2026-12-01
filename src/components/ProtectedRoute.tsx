import React from 'react';
import { useAuth } from '../context/AuthContext';
import { needsAccountSetup } from '../types/models';

interface ProtectedRouteProps {
  allowedRoles: ('student' | 'admin')[];
  requireSetupComplete?: boolean;
  fallbackUnauthenticated: React.ReactNode;
  fallbackNeedsSetup?: React.ReactNode;
  fallbackWrongRole: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Role-based protected route guard enforcing authentication, account setup completion,
 * and strict student vs. admin role boundaries.
 */
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  allowedRoles,
  requireSetupComplete = true,
  fallbackUnauthenticated,
  fallbackNeedsSetup,
  fallbackWrongRole,
  children,
}) => {
  const { currentUser, isAuthenticated } = useAuth();

  if (!isAuthenticated || !currentUser) {
    return <>{fallbackUnauthenticated}</>;
  }

  if (!allowedRoles.includes(currentUser.role)) {
    return <>{fallbackWrongRole}</>;
  }

  if (requireSetupComplete && needsAccountSetup(currentUser) && fallbackNeedsSetup) {
    return <>{fallbackNeedsSetup}</>;
  }

  return <>{children}</>;
};

