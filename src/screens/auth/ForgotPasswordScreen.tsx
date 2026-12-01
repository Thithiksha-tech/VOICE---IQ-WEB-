import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Check,
  Eye,
  EyeOff,
  Hash,
  Lock,
  MailCheck,
  Send,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiService } from '../../services/apiService';

interface ForgotPasswordScreenProps {
  initialUsername?: string;
  onBack: (returnedUsername?: string, toastMessage?: string) => void;
}

export const ForgotPasswordScreen: React.FC<ForgotPasswordScreenProps> = ({
  initialUsername = '',
  onBack,
}) => {
  const { isAuthenticated, logout } = useAuth();
  const [username, setUsername] = useState(initialUsername);
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [obscurePassword, setObscurePassword] = useState(true);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) {
      setErrorMessage('Please enter your email or register number');
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiService.forgotPassword(username);
      setCodeSent(true);
      setInfoMessage(res.message);
      setDevCodeHint(res.devCode ?? null);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not send the reset code.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setErrorMessage('Enter the 6-digit code from the email');
      return;
    }
    if (newPassword.length < 6) {
      setErrorMessage('Password must be at least 6 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match');
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const message = await apiService.resetPassword(username, code, newPassword);
      if (isAuthenticated) {
        logout();
        onBack(username.trim(), 'Password changed. Please sign in with your new password.');
        return;
      }
      onBack(username.trim(), message);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not reset the password.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-editorial-dusk flex items-center justify-center px-5 py-10 text-white">
      <div className="w-full max-w-md glass-dusk rounded-[28px] p-7">
        <div className="flex items-center gap-3 mb-5">
          <button
            type="button"
            onClick={() => onBack()}
            className="p-2 -ml-2 rounded-full hover:bg-white/10 text-white cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-editorial text-3xl font-semibold text-white">Reset Password</h1>
        </div>

        <p className="text-xs sm:text-sm text-white/80 leading-relaxed mb-5">
          {codeSent
            ? 'Enter the 6-digit code we emailed you and choose a new password.'
            : 'Enter your email or register number. We will send a 6-digit code to your verified email.'}
        </p>

        {errorMessage && (
          <div className="p-3 mb-4 rounded-2xl bg-rose-500/20 border border-rose-300/40 flex items-start gap-2.5 text-rose-100 text-[13px]">
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {codeSent && infoMessage && !errorMessage && (
          <div className="p-3 mb-4 rounded-2xl bg-emerald-500/20 border border-emerald-300/40 flex items-start gap-2.5 text-emerald-100 text-[13px]">
            <MailCheck className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <div>
              <p>{infoMessage}</p>
              {devCodeHint && (
                <p className="mt-1 font-semibold">
                  Dev Code: <span className="font-mono tracking-widest">{devCodeHint}</span>
                </p>
              )}
            </div>
          </div>
        )}

        <form onSubmit={handleSendCode} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-white/80 mb-1.5">
              Email or Register number
            </label>
            <div className="relative">
              <BadgeCheck className="w-5 h-5 text-[#6D6270] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                disabled={codeSent}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Register number or verified email"
                className="w-full pl-11 pr-4 py-3 bg-[#FAF6F0] disabled:opacity-70 rounded-2xl text-[15px] text-[#24211D] placeholder-[#8E847C] focus:outline-none focus:ring-2 focus:ring-[#E8B18E]"
              />
            </div>
          </div>

          {!codeSent && (
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 px-6 bg-[#352C44] hover:bg-[#2A2237] disabled:opacity-60 text-[#FAF6F0] font-semibold text-[15px] rounded-2xl border border-white/15 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isLoading ? (
                <span className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <Send className="w-[18px] h-[18px]" />
                  <span>Send Code</span>
                </>
              )}
            </button>
          )}
        </form>

        {codeSent && (
          <form onSubmit={handleResetPassword} className="space-y-4 mt-4">
            <div>
              <label className="block text-xs font-semibold text-white/80 mb-1.5">
                6-digit code
              </label>
              <div className="relative">
                <Hash className="w-5 h-5 text-[#6D6270] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                  className="w-full pl-11 pr-4 py-3 bg-[#FAF6F0] rounded-2xl text-[15px] tracking-widest font-mono text-[#24211D] focus:outline-none focus:ring-2 focus:ring-[#E8B18E]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-white/80 mb-1.5">
                New password
              </label>
              <div className="relative">
                <Lock className="w-5 h-5 text-[#6D6270] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={obscurePassword ? 'password' : 'text'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full pl-11 pr-11 py-3 bg-[#FAF6F0] rounded-2xl text-[15px] text-[#24211D] placeholder-[#8E847C] focus:outline-none focus:ring-2 focus:ring-[#E8B18E]"
                />
                <button
                  type="button"
                  onClick={() => setObscurePassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6D6270] p-1"
                >
                  {obscurePassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-white/80 mb-1.5">
                Confirm new password
              </label>
              <div className="relative">
                <Lock className="w-5 h-5 text-[#6D6270] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={obscurePassword ? 'password' : 'text'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat new password"
                  className="w-full pl-11 pr-4 py-3 bg-[#FAF6F0] rounded-2xl text-[15px] text-[#24211D] placeholder-[#8E847C] focus:outline-none focus:ring-2 focus:ring-[#E8B18E]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 px-6 bg-[#4E6947] hover:bg-[#40583A] disabled:opacity-60 text-white font-semibold text-[15px] rounded-2xl flex items-center justify-center gap-2 cursor-pointer"
            >
              {isLoading ? (
                <span className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <Check className="w-[18px] h-[18px]" />
                  <span>Reset Password</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                setCodeSent(false);
                setErrorMessage(null);
                setDevCodeHint(null);
                setCode('');
              }}
              className="w-full text-center text-xs font-medium text-[#F4D0B9] hover:underline py-1.5 cursor-pointer"
            >
              Didn&apos;t get it? Send a new code
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
