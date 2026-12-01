import React, { useState } from 'react';
import { ArrowLeft, Mail, KeyRound, CheckCircle2, Info } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiService } from '../../services/apiService';

interface ChangeEmailScreenProps {
  onBack: (toastMessage?: string) => void;
}

export const ChangeEmailScreen: React.FC<ChangeEmailScreenProps> = ({ onBack }) => {
  const { currentUser, applyProfile } = useAuth();
  const token = currentUser?.token ?? null;

  const [email, setEmail] = useState(currentUser?.email || '');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!email.trim().includes('@')) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    setIsSending(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await apiService.sendEmailCode(email.trim(), token);
      setCodeSent(true);
      setStatusMessage(res.message);
      setDevCodeHint(res.devCode ?? null);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to send code.');
    } finally {
      setIsSending(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (code.trim().length < 4) {
      setErrorMessage('Please enter the verification code.');
      return;
    }
    setIsVerifying(true);
    setErrorMessage(null);
    try {
      const updatedUser = await apiService.verifyEmail(code.trim(), token);
      applyProfile(updatedUser);
      onBack('Email updated and verified.');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="min-h-screen bg-editorial-olive text-[#1F1E19] flex flex-col items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-md space-y-5">
        <button
          onClick={() => onBack()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#EAE5D9] hover:bg-[#DFD9C9] border border-[#C9C2B2] text-xs font-semibold text-[#1F1E19] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Profile
        </button>

        <div className="glass-olive rounded-[28px] p-6 sm:p-8 space-y-5">
          <div>
            <p className="text-xs uppercase tracking-wider text-[#6E6756] font-semibold">
              Account Security
            </p>
            <h1 className="font-editorial text-4xl font-bold text-[#1F1E19] mt-1">
              Update Email
            </h1>
            <p className="text-xs sm:text-sm text-[#4A483F] mt-1">
              Send a 6-digit verification code to bind a new email to your VoiceIQ profile.
            </p>
          </div>

          {errorMessage && (
            <div className="rounded-xl bg-[#8E3B2E]/10 border border-[#8E3B2E]/30 p-3 text-xs font-semibold text-[#8E3B2E]">
              {errorMessage}
            </div>
          )}

          {statusMessage && (
            <div className="rounded-xl bg-[#3E5C45]/10 border border-[#3E5C45]/30 p-3 text-xs font-semibold text-[#3E5C45] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{statusMessage}</span>
            </div>
          )}

          {devCodeHint && (
            <div className="rounded-xl bg-[#EAE5D9] border border-[#C9C2B2] text-[#1F1E19] p-3 text-xs flex items-center gap-2 font-medium">
              <Info className="w-4 h-4 text-[#9A6B26] shrink-0" />
              <span>
                Verification code (no SMTP configured): <strong>{devCodeHint}</strong>
              </span>
            </div>
          )}

          <form onSubmit={handleSendCode} className="space-y-3">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#6E6756]">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#6E6756] absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@university.edu"
                required
                className="w-full pl-11 pr-4 py-3 rounded-xl bg-white border border-[#C9C2B2] text-[#1F1E19] placeholder:text-[#6E6756] text-sm focus:outline-none focus:ring-2 focus:ring-[#26241E]/20"
              />
            </div>
            <button
              type="submit"
              disabled={isSending}
              className="w-full py-3 rounded-full bg-[#26241E] hover:bg-[#1F1E19] text-[#F7F5EE] text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSending
                ? 'Sending...'
                : codeSent
                  ? 'Resend Verification Code'
                  : 'Send Verification Code'}
            </button>
          </form>

          {codeSent && (
            <form onSubmit={handleVerify} className="space-y-3 pt-4 border-t border-[#DED9CC]">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#6E6756]">
                6-Digit Verification Code
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#6E6756] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Enter 6-digit code"
                  required
                  className="w-full pl-11 pr-4 py-3 rounded-xl bg-white border border-[#C9C2B2] text-[#1F1E19] placeholder:text-[#6E6756] text-sm tracking-widest focus:outline-none focus:ring-2 focus:ring-[#26241E]/20"
                />
              </div>
              <button
                type="submit"
                disabled={isVerifying}
                className="w-full py-3 rounded-full bg-[#8C4A3C] hover:bg-[#7A3F33] text-[#F7F5EE] text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {isVerifying ? 'Verifying...' : 'Verify & Save Email'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
