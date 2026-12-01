import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { UserModel } from '../types/models';
import { apiService } from '../services/apiService';

const STORAGE_KEY = 'voiceiq_user';

interface RegisterParams {
  name: string;
  email: string;
  password: string;
  registerNumber?: string;
  verificationCode?: string;
}

interface AuthContextValue {
  currentUser: UserModel | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isLoading: boolean;
  isInitializing: boolean;
  errorMessage: string | null;
  login: (username: string, password: string) => Promise<boolean>;
  register: (params: RegisterParams) => Promise<boolean>;
  applyProfile: (user: UserModel) => void;
  logout: () => void;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<UserModel | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const persistUser = (user: UserModel | null) => {
    if (user) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  };

  const logout = useCallback(() => {
    persistUser(null);
    setCurrentUser(null);
    setErrorMessage(null);
  }, []);

  useEffect(() => {
    apiService.onUnauthorized = () => {
      logout();
    };
    return () => {
      apiService.onUnauthorized = null;
    };
  }, [logout]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as UserModel;
        if (parsed && parsed.token) {
          setCurrentUser(parsed);
        }
      }
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    } finally {
      setIsInitializing(false);
    }
  }, []);

  const login = async (username: string, password: string): Promise<boolean> => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const user = await apiService.login(username, password);
      setCurrentUser(user);
      persistUser(user);
      return true;
    } catch (err: any) {
      setErrorMessage(err?.message || 'Invalid email/register number or password.');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (params: RegisterParams): Promise<boolean> => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const user = await apiService.register(params);
      setCurrentUser(user);
      persistUser(user);
      return true;
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not create account.');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const applyProfile = useCallback((profile: UserModel) => {
    setCurrentUser((prev) => {
      const updated: UserModel = {
        ...profile,
        token: profile.token ?? prev?.token ?? null,
      };
      persistUser(updated);
      return updated;
    });
  }, []);

  const clearError = useCallback(() => setErrorMessage(null), []);

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        isAuthenticated: Boolean(currentUser && currentUser.token),
        isAdmin: currentUser?.role === 'admin',
        isLoading,
        isInitializing,
        errorMessage,
        login,
        register,
        applyProfile,
        logout,
        clearError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
