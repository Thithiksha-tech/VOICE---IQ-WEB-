import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Hash,
  Lock,
  LogOut,
  Mail,
  MailCheck,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiService } from '../../services/apiService';

export const AccountSetupScreen: React.FC = () => {
  const { currentUser, applyProfile, logout } = useAuth();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [obscurePassword, setObscurePassword] = useState(true);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const emailDone = currentUser?.emailVerified ?? false;
  const firstName = (currentUser?.name || '').split(' ')[0] || 'Student';
  const token = currentUser?.token;

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setErrorMessage('Please enter a valid email');
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await apiService.sendEmailCode(email, token);
      setCodeSent(true);
      setInfoMessage(res.message);
      setDevCodeHint(res.devCode ?? null);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not send verification code.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!/^\d{6}$/.test(code.trim())) {
      setErrorMessage('Enter the 6-digit code from the email');
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const profile = await apiService.verifyEmail(code, token);
      setInfoMessage(null);
      setDevCodeHint(null);
      applyProfile(profile);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not verify the code.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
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
      const profile = await apiService.setPassword(newPassword, token);
      applyProfile(profile);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not save the new password.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-editorial-dusk flex items-center justify-center px-5 py-10 text-white">
      <div className="w-full max-w-md glass-dusk rounded-[28px] p-7">
        <h1 className="font-editorial text-4xl font-semibold text-white">
          Welcome, {firstName}
        </h1>
        <p className="text-xs text-white/75 mt-1.5">
          Register No. {currentUser?.registerNumber || ''} • Let&apos;s set up your space
        </p>

        {/* 2-Step Progress Chips */}
        <div className="flex items-center gap-4 my-6">
          <div className="flex items-center gap-2 flex-1">
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white ${
                emailDone ? 'bg-[#4E6947]' : 'bg-[#352C44] border border-white/25'
              }`}
            >
              {emailDone ? <Check className="w-4 h-4" /> : '1'}
            </div>
            <span className={`text-xs ${emailDone ? 'text-emerald-200' : 'text-white font-semibold'}`}>
              Verify email
            </span>
          </div>

          <div className="flex items-center gap-2 flex-1">
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white ${
                emailDone ? 'bg-[#352C44] border border-white/25' : 'bg-white/15'
              }`}
            >
              2
            </div>
            <span className={`text-xs ${emailDone ? 'text-white font-semibold' : 'text-white/60'}`}>
              Set password
            </span>
          </div>
        </div>

        {errorMessage && (
          <div className="p-3 mb-4 rounded-2xl bg-rose-500/20 border border-rose-300/40 flex items-start gap-2.5 text-rose-100 text-[13px]">
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}
        {infoMessage && !errorMessage && (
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
        {emailDone && (
          <div className="p-3 mb-4 rounded-2xl bg-emerald-500/20 border border-emerald-300/40 flex items-start gap-2.5 text-emerald-100 text-[13px]">
            <ShieldCheck className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <span>Email verified: {currentUser?.email}</span>
          </div>
        )}

        {!emailDone ? (
          <div className="space-y-4">
            <p className="text-xs text-white/75 leading-relaxed">
              Add an email you can access. We will use it to reset your password if you ever
              forget it.
            </p>

            <form onSubmit={handleSendCode} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-white/80 mb-1.5">
                  Your email
                </label>
                <div className="relative">
                  <Mail className="w-5 h-5 text-[#6D6270] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    disabled={codeSent}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@gmail.com"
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
              <form onSubmit={handleVerifyCode} className="space-y-3">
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

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3.5 px-6 bg-[#4E6947] hover:bg-[#40583A] disabled:opacity-60 text-white font-semibold text-[15px] rounded-2xl flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isLoading ? (
                    <span className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <CheckCircle2 className="w-[18px] h-[18px]" />
                      <span>Verify Email</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    setCodeSent(false);
                    setInfoMessage(null);
                    setDevCodeHint(null);
                    setErrorMessage(null);
                    setCode('');
                  }}
                  className="w-full text-center text-xs font-medium text-[#F4D0B9] hover:underline py-1.5 cursor-pointer"
                >
                  Wrong email or no code? Change email
                </button>
              </form>
            )}
          </div>
        ) : (
          <form onSubmit={handleSavePassword} className="space-y-4">
            <p className="text-xs text-white/75 leading-relaxed">
              Choose your own password. Your default password will stop working.
            </p>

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
              className="w-full py-3.5 px-6 bg-[#352C44] hover:bg-[#2A2237] disabled:opacity-60 text-[#FAF6F0] font-semibold text-[15px] rounded-2xl border border-white/15 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isLoading ? (
                <span className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <Check className="w-[18px] h-[18px]" />
                  <span>Save Password &amp; Continue</span>
                </>
              )}
            </button>
          </form>
        )}

        <div className="mt-6 flex justify-center">
          <button
            type="button"
            disabled={isLoading}
            onClick={logout}
            className="inline-flex items-center gap-2 text-xs text-white/75 hover:text-white py-2 px-3 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );
};
