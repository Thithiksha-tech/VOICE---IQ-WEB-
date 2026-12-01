import React, { useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  Hash,
  Lock,
  LogIn,
  Mail,
  MailCheck,
  Mic,
  Send,
  Sparkles,
  User,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiService } from '../../services/apiService';

type AuthTab = 'signin' | 'signup' | 'verify';

interface LoginScreenProps {
  onOpenForgotPassword: (initialUsername: string) => void;
  prefilledUsername?: string;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onOpenForgotPassword,
  prefilledUsername = '',
}) => {
  const { login, register, isLoading, errorMessage, clearError } = useAuth();
  const [activeTab, setActiveTab] = useState<AuthTab>('signin');

  const [username, setUsername] = useState(prefilledUsername);
  const [password, setPassword] = useState('');
  const [obscurePassword, setObscurePassword] = useState(true);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [registerNumber, setRegisterNumber] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirmPassword, setSignupConfirmPassword] = useState('');

  const [verifyEmailAddr, setVerifyEmailAddr] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifySuccess, setVerifySuccess] = useState<string | null>(null);
  const [verifyInfo, setVerifyInfo] = useState<string | null>(null);
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);

  const switchTab = (tab: AuthTab) => {
    setActiveTab(tab);
    setValidationError(null);
    setVerifySuccess(null);
    clearError();
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    if (!username.trim()) {
      setValidationError('Please enter your register number or email');
      return;
    }
    if (!password) {
      setValidationError('Please enter password');
      return;
    }
    await login(username.trim(), password);
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    if (!fullName.trim()) {
      setValidationError('Please enter your full name');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(signupEmail.trim())) {
      setValidationError('Please enter a valid email address');
      return;
    }
    if (signupPassword.length < 6) {
      setValidationError('Password must be at least 6 characters');
      return;
    }
    if (signupPassword !== signupConfirmPassword) {
      setValidationError('Passwords do not match');
      return;
    }

    await register({
      name: fullName.trim(),
      email: signupEmail.trim().toLowerCase(),
      password: signupPassword,
      registerNumber: registerNumber.trim() || undefined,
    });
  };

  const handleSendVerificationCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setVerifySuccess(null);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(verifyEmailAddr.trim())) {
      setValidationError('Please enter a valid email address');
      return;
    }
    setVerifyLoading(true);
    try {
      const res = await apiService.sendVerificationCode(verifyEmailAddr.trim(), 'verify_email');
      setCodeSent(true);
      setVerifyInfo(res.message);
      setDevCodeHint(res.devCode ?? null);
    } catch (err: any) {
      setValidationError(err?.message || 'Could not send verification code.');
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    if (!/^\d{6}$/.test(verifyCode.trim())) {
      setValidationError('Enter the 6-digit verification code');
      return;
    }
    setVerifyLoading(true);
    try {
      const msg = await apiService.verifyPublicCode(
        verifyEmailAddr.trim(),
        verifyCode.trim(),
        'verify_email'
      );
      setVerifySuccess(msg);
      setVerifyInfo(null);
      setDevCodeHint(null);
      setSignupEmail(verifyEmailAddr.trim().toLowerCase());
      setUsername(verifyEmailAddr.trim().toLowerCase());
    } catch (err: any) {
      setValidationError(err?.message || 'Could not verify the code.');
    } finally {
      setVerifyLoading(false);
    }
  };

  const displayError = validationError || errorMessage;

  return (
    <div className="min-h-screen bg-editorial-dusk flex items-center justify-center px-5 py-10 text-white">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Editorial Hero Column (mirrors Reference Screen 1) */}
        <div className="lg:col-span-5 text-center lg:text-left space-y-6 px-2">
          <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/20 text-xs tracking-wide text-[#F5E6DC]">
            <Sparkles className="w-3.5 h-3.5 text-[#E8B18E]" />
            <span>A calm space to master your voice</span>
          </div>

          <div className="flex flex-col items-center lg:items-start">
            <div className="w-16 h-16 rounded-full bg-white/12 border border-white/25 flex items-center justify-center mb-4 shadow-lg">
              <Mic className="w-7 h-7 text-[#F9E7DC]" />
            </div>
            <h1 className="font-editorial text-5xl sm:text-6xl font-semibold tracking-tight text-white">
              VOICE<span className="italic font-normal text-[#F0C7AE]">IQ</span>
            </h1>
            <p className="text-sm text-white/75 mt-2 max-w-xs leading-relaxed">
              Speak naturally, hear every nuance, and receive thoughtful AI coaching tailored to
              your voice.
            </p>
          </div>

          <div className="hidden lg:grid gap-4 pt-2">
            {[
              ['Verbatim Transcription', 'Exact Faster-Whisper capture including pauses & fillers'],
              ['Acoustic Confidence', 'Real vocal energy & pitch stability profiling'],
              ['Tailored Coaching', 'Specific strengths & polished rewrites of your answer'],
            ].map(([title, desc]) => (
              <div
                key={title}
                className="flex items-start gap-3 bg-white/6 border border-white/10 rounded-2xl p-3.5 backdrop-blur-sm"
              >
                <span className="mt-1 w-2 h-2 rounded-full bg-[#E8B18E] flex-shrink-0" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#F5E6DC]">
                    {title}
                  </p>
                  <p className="text-xs text-white/70 mt-0.5">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Frosted Glass Auth Card */}
        <div className="lg:col-span-7 glass-dusk rounded-[28px] p-6 sm:p-8">
          {/* Segmented Pill Switcher */}
          <div className="grid grid-cols-3 gap-1 bg-black/25 p-1.5 rounded-2xl mb-6 border border-white/10">
            {(
              [
                ['signin', 'Sign In'],
                ['signup', 'Create Account'],
                ['verify', 'Verify Email'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => switchTab(key)}
                className={`py-2 px-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  activeTab === key
                    ? 'bg-[#FAF6F0] text-[#2B2233] shadow-sm'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Error Banner */}
          {displayError && (
            <div className="p-3.5 mb-4 rounded-2xl bg-rose-500/20 border border-rose-300/40 flex items-start gap-2.5 text-rose-100 text-[13px]">
              <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-rose-200" />
              <span>{displayError}</span>
            </div>
          )}

          {/* TAB 1: SIGN IN */}
          {activeTab === 'signin' && (
            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-white/80 mb-1.5">
                  Email or Register Number
                </label>
                <div className="relative">
                  <BadgeCheck className="w-5 h-5 text-[#6D6270] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setValidationError(null);
                      if (errorMessage) clearError();
                    }}
                    placeholder="name@example.com or 714024104189"
                    className="w-full pl-11 pr-4 py-3 bg-[#FAF6F0] border border-white/40 rounded-2xl text-[15px] text-[#24211D] placeholder-[#8E847C] focus:outline-none focus:ring-2 focus:ring-[#E8B18E]"
                  />
                </div>
                <p className="text-[11px] text-white/65 mt-1.5 ml-1">
                  Students: register number or email • Staff: admin email
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-white/80 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-5 h-5 text-[#6D6270] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={obscurePassword ? 'password' : 'text'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setValidationError(null);
                      if (errorMessage) clearError();
                    }}
                    placeholder="Enter your password"
                    className="w-full pl-11 pr-11 py-3 bg-[#FAF6F0] border border-white/40 rounded-2xl text-[15px] text-[#24211D] placeholder-[#8E847C] focus:outline-none focus:ring-2 focus:ring-[#E8B18E]"
                  />
                  <button
                    type="button"
                    onClick={() => setObscurePassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6D6270] hover:text-[#24211D] p-1"
                    aria-label={obscurePassword ? 'Show password' : 'Hide password'}
                  >
                    {obscurePassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-0.5">
                <button
                  type="button"
                  onClick={() => switchTab('signup')}
                  className="text-xs font-semibold text-[#F4D0B9] hover:underline cursor-pointer"
                >
                  New here? Create Account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearError();
                    onOpenForgotPassword(username.trim());
                  }}
                  className="text-xs font-semibold text-white/85 hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3.5 px-6 bg-[#352C44] hover:bg-[#2A2237] disabled:opacity-60 text-[#FAF6F0] font-semibold text-[15px] rounded-2xl shadow-lg border border-white/15 flex items-center justify-center gap-2 transition cursor-pointer"
              >
                {isLoading ? (
                  <span className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <LogIn className="w-[18px] h-[18px]" />
                    <span>Sign In</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* TAB 2: CREATE ACCOUNT */}
          {activeTab === 'signup' && (
            <form onSubmit={handleSignUp} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-white/80 mb-1">Full Name</label>
                <div className="relative">
                  <User className="w-5 h-5 text-[#6D6270] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      setValidationError(null);
                      if (errorMessage) clearError();
                    }}
                    placeholder="e.g. Rahul Sharma"
                    className="w-full pl-11 pr-4 py-2.5 bg-[#FAF6F0] rounded-2xl text-[15px] text-[#24211D] placeholder-[#8E847C] focus:outline-none focus:ring-2 focus:ring-[#E8B18E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-white/80 mb-1">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#6D6270] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      autoComplete="email"
                      value={signupEmail}
                      onChange={(e) => {
                        setSignupEmail(e.target.value);
                        setValidationError(null);
                        if (errorMessage) clearError();
                      }}
                      placeholder="you@example.com"
                      className="w-full pl-10 pr-3 py-2.5 bg-[#FAF6F0] rounded-2xl text-sm text-[#24211D] placeholder-[#8E847C] focus:outline-none focus:ring-2 focus:ring-[#E8B18E]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-white/80 mb-1">
                    Register No. <span className="font-normal text-white/60">(optional)</span>
                  </label>
                  <div className="relative">
                    <BadgeCheck className="w-4 h-4 text-[#6D6270] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={registerNumber}
                      onChange={(e) => {
                        setRegisterNumber(e.target.value);
                        setValidationError(null);
                        if (errorMessage) clearError();
                      }}
                      placeholder="714024104195"
                      className="w-full pl-10 pr-3 py-2.5 bg-[#FAF6F0] rounded-2xl text-sm text-[#24211D] placeholder-[#8E847C] focus:outline-none focus:ring-2 focus:ring-[#E8B18E]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-white/80 mb-1">Password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#6D6270] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={obscurePassword ? 'password' : 'text'}
                      autoComplete="new-password"
                      value={signupPassword}
                      onChange={(e) => {
                        setSignupPassword(e.target.value);
                        setValidationError(null);
                        if (errorMessage) clearError();
                      }}
                      placeholder="6+ characters"
                      className="w-full pl-10 pr-9 py-2.5 bg-[#FAF6F0] rounded-2xl text-sm text-[#24211D] placeholder-[#8E847C] focus:outline-none focus:ring-2 focus:ring-[#E8B18E]"
                    />
                    <button
                      type="button"
                      onClick={() => setObscurePassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6D6270] p-1"
                    >
                      {obscurePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-white/80 mb-1">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#6D6270] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={obscurePassword ? 'password' : 'text'}
                      autoComplete="new-password"
                      value={signupConfirmPassword}
                      onChange={(e) => {
                        setSignupConfirmPassword(e.target.value);
                        setValidationError(null);
                        if (errorMessage) clearError();
                      }}
                      placeholder="Repeat password"
                      className="w-full pl-10 pr-3 py-2.5 bg-[#FAF6F0] rounded-2xl text-sm text-[#24211D] placeholder-[#8E847C] focus:outline-none focus:ring-2 focus:ring-[#E8B18E]"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3.5 px-6 bg-[#352C44] hover:bg-[#2A2237] disabled:opacity-60 text-[#FAF6F0] font-semibold text-[15px] rounded-2xl shadow-lg border border-white/15 flex items-center justify-center gap-2 transition cursor-pointer"
              >
                {isLoading ? (
                  <span className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <UserPlus className="w-[18px] h-[18px]" />
                    <span>Create Account</span>
                  </>
                )}
              </button>

              <p className="text-center text-xs text-white/75 pt-1">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchTab('signin')}
                  className="text-[#F4D0B9] font-semibold hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </p>
            </form>
          )}

          {/* TAB 3: VERIFY EMAIL */}
          {activeTab === 'verify' && (
            <div className="space-y-4">
              <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
                Verify an email address with a 6-digit code (works for newly registering emails and
                existing accounts).
              </p>

              {verifySuccess && (
                <div className="p-3.5 rounded-2xl bg-emerald-500/20 border border-emerald-300/40 flex items-start gap-2.5 text-emerald-100 text-[13px]">
                  <CheckCircle2 className="w-5 h-5 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">{verifySuccess}</p>
                    <button
                      type="button"
                      onClick={() => switchTab('signup')}
                      className="mt-1 text-xs font-bold text-[#F4D0B9] hover:underline cursor-pointer"
                    >
                      Continue to Create Account →
                    </button>
                  </div>
                </div>
              )}

              {verifyInfo && !displayError && !verifySuccess && (
                <div className="p-3.5 rounded-2xl bg-emerald-500/20 border border-emerald-300/40 flex items-start gap-2.5 text-emerald-100 text-[13px]">
                  <MailCheck className="w-5 h-5 flex-shrink-0 mt-0.5" />
                  <div>
                    <p>{verifyInfo}</p>
                    {devCodeHint && (
                      <p className="mt-1 font-semibold">
                        Dev Code: <span className="font-mono tracking-widest">{devCodeHint}</span>
                      </p>
                    )}
                  </div>
                </div>
              )}

              <form onSubmit={handleSendVerificationCode} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-white/80 mb-1.5">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-5 h-5 text-[#6D6270] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      disabled={codeSent}
                      value={verifyEmailAddr}
                      onChange={(e) => {
                        setVerifyEmailAddr(e.target.value);
                        setValidationError(null);
                      }}
                      placeholder="name@example.com"
                      className="w-full pl-11 pr-4 py-3 bg-[#FAF6F0] disabled:opacity-70 rounded-2xl text-[15px] text-[#24211D] placeholder-[#8E847C] focus:outline-none focus:ring-2 focus:ring-[#E8B18E]"
                    />
                  </div>
                </div>

                {!codeSent && (
                  <button
                    type="submit"
                    disabled={verifyLoading}
                    className="w-full py-3.5 px-6 bg-[#352C44] hover:bg-[#2A2237] disabled:opacity-60 text-[#FAF6F0] font-semibold text-[15px] rounded-2xl border border-white/15 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {verifyLoading ? (
                      <span className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <Send className="w-[18px] h-[18px]" />
                        <span>Send Verification Code</span>
                      </>
                    )}
                  </button>
                )}
              </form>

              {codeSent && !verifySuccess && (
                <form onSubmit={handleVerifyCode} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-white/80 mb-1.5">
                      6-Digit Verification Code
                    </label>
                    <div className="relative">
                      <Hash className="w-5 h-5 text-[#6D6270] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={verifyCode}
                        onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, ''))}
                        placeholder="123456"
                        className="w-full pl-11 pr-4 py-3 bg-[#FAF6F0] rounded-2xl text-[15px] tracking-widest font-mono text-[#24211D] focus:outline-none focus:ring-2 focus:ring-[#E8B18E]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={verifyLoading}
                    className="w-full py-3.5 px-6 bg-[#4E6947] hover:bg-[#40583A] disabled:opacity-60 text-white font-semibold text-[15px] rounded-2xl flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {verifyLoading ? (
                      <span className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <CheckCircle2 className="w-[18px] h-[18px]" />
                        <span>Verify Code</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={verifyLoading}
                    onClick={() => {
                      setCodeSent(false);
                      setVerifyInfo(null);
                      setDevCodeHint(null);
                      setValidationError(null);
                      setVerifyCode('');
                    }}
                    className="w-full text-center text-xs font-medium text-[#F4D0B9] hover:underline py-1 cursor-pointer"
                  >
                    Use another email or resend code
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
