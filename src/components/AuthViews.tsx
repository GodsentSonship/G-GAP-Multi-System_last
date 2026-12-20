import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { EmployeeOnboardingForm } from './EmployeeOnboardingForm';

const REMEMBERED_EMAIL_KEY = 'ggap_remembered_email';

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.4c-.2 1.2-1.5 3.6-5.4 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
      />
      <path
        fill="#34A853"
        d="M3.3 7.5l3.2 2.3C7.4 7.7 9.5 6.2 12 6.2c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2.2 12 2.2 8.2 2.2 4.9 4.4 3.3 7.5z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.8c2.6 0 4.8-.9 6.4-2.4l-3-2.5c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.6 3.2 4.9 5.5 8.8 5.5z"
      />
      <path
        fill="#4285F4"
        d="M21.4 12.2c0-.6-.1-1.2-.2-1.8H12v3.9h5.4c-.3 1.4-1.1 2.5-2.1 3.1l3 2.5c1.8-1.7 3.1-4.2 3.1-7.7z"
      />
    </svg>
  );
}

function ChamferCornerBrackets() {
  return (
    <>
      {/* Top-right luminous cyan glass corner bracket */}
      <svg
        viewBox="0 0 64 64"
        className="pointer-events-none absolute -top-2 -right-2 z-20 size-12 text-sky-400/80 drop-shadow-[0_0_12px_rgba(56,189,248,0.45)]"
        aria-hidden="true"
      >
        <path
          d="M18 10 L48 10 Q54 10 54 16 L54 46 Z"
          fill="rgba(56, 189, 248, 0.16)"
          stroke="currentColor"
          strokeWidth="1.5"
        />
      </svg>
      {/* Bottom-left luminous cyan glass corner bracket */}
      <svg
        viewBox="0 0 64 64"
        className="pointer-events-none absolute -bottom-2 -left-2 z-20 size-12 text-sky-400/80 drop-shadow-[0_0_12px_rgba(56,189,248,0.45)]"
        aria-hidden="true"
      >
        <path
          d="M10 18 L10 48 Q10 54 16 54 L46 54 Z"
          fill="rgba(56, 189, 248, 0.16)"
          stroke="currentColor"
          strokeWidth="1.5"
        />
      </svg>
    </>
  );
}

function GlassyChamferCard({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <ChamferCornerBrackets />
      <div className="auth-chamfer-frame">
        <div className="auth-chamfer-inner p-5 sm:p-8 text-slate-100">{children}</div>
      </div>
    </div>
  );
}

function GlassyAuthStage({
  backLabel,
  onBack,
  children,
  maxWidthClass = 'max-w-[460px]',
}: {
  backLabel: string;
  onBack: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  return (
    <div className="auth-obsidian-stage flex min-h-screen flex-col items-center justify-center px-4 py-8 sm:px-6">
      <div className="auth-light-ribbon" aria-hidden="true" />

      <div className={`relative z-10 mb-5 flex w-full ${maxWidthClass} items-center justify-between gap-2 sm:gap-4`}>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-300 transition-colors hover:text-white cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="size-4" />
          {backLabel}
        </button>
        <span className="truncate text-xs font-medium tracking-wide text-slate-400">
          G&apos;GAP Multi-System
        </span>
      </div>

      <div className={`relative z-10 w-full ${maxWidthClass}`}>{children}</div>
    </div>
  );
}

const DARK_INPUT_WRAP =
  'flex h-11 w-full items-center gap-2.5 rounded-lg border border-white/15 bg-[#0a1322]/85 px-3 text-sm text-white transition focus-within:border-sky-400/80 focus-within:ring-2 focus-within:ring-sky-400/20';

function PasswordResetFlow({
  initialEmail = '',
  submitLabel = 'Change password',
  requestLabel = 'Send reset code',
  darkGlass = true,
  onSuccess,
}: {
  initialEmail?: string;
  submitLabel?: string;
  requestLabel?: string;
  darkGlass?: boolean;
  onSuccess: (emailUsed: string) => void;
}) {
  const { toast } = useApp();
  const [step, setStep] = useState<'ask' | 'code' | 'done'>('ask');
  const [email, setEmail] = useState(initialEmail);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [smsWarning, setSmsWarning] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [channels, setChannels] = useState<{
    checked: boolean;
    sms: boolean;
    email: boolean;
  }>({ checked: false, sms: false, email: false });

  useEffect(() => {
    if (initialEmail) setEmail(initialEmail);
  }, [initialEmail]);

  useEffect(() => {
    let active = true;
    api
      .getAuthStatus()
      .then((res) => {
        if (!active) return;
        setChannels({
          checked: true,
          sms: Boolean(res.smsResetConfigured),
          email: Boolean(res.emailResetConfigured),
        });
      })
      .catch(() => {
        if (active) setChannels({ checked: true, sms: false, email: false });
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  async function requestCode(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setErrorMsg('');
    setSmsWarning('');
    setStatusMessage('');
    setBusy(true);
    try {
      const res = await api.requestReset(email.trim(), phone.trim());
      setCooldown(res.resendAfterSeconds || 60);
      if (res.delivery === 'not_configured' || !res.smsConfigured) {
        setSmsWarning(res.message);
        return;
      }
      setStatusMessage(res.message);
      setStep('code');
      toast('6-digit reset code sent by SMS to your phone.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to request verification code.';
      setErrorMsg(msg);
      const waitMatch = msg.match(/wait (\d+)s/i);
      if (waitMatch) setCooldown(Number(waitMatch[1]));
    } finally {
      setBusy(false);
    }
  }

  async function confirmCode(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    const cleanCode = code.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setErrorMsg('Enter the 6-digit SMS code sent to your phone.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.confirmReset(email.trim(), cleanCode, newPassword);
      setStep('done');
      toast(res.message || 'Password updated. You can sign in now.');
      onSuccess(email.trim());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setBusy(false);
    }
  }

  const labelCls = darkGlass ? 'font-medium text-slate-200' : 'font-medium text-foreground';
  const mutedCls = darkGlass ? 'text-slate-300' : 'text-muted-foreground';
  const inputCls = darkGlass
    ? 'h-11 w-full rounded-lg border border-white/15 bg-[#0a1322]/85 px-3 text-sm text-white placeholder:text-slate-400 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/20'
    : 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none';
  const primaryBtnCls = darkGlass
    ? 'min-h-[44px] w-full rounded-lg bg-gradient-to-r from-[#1d75e8] to-[#0ea5e9] px-4 text-sm font-semibold text-white shadow-[0_10px_28px_-8px_rgba(14,165,233,0.65)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer'
    : 'min-h-[42px] w-full rounded-md bg-primary text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';

  if (step === 'done') {
    return (
      <div
        className={`mt-4 space-y-3 rounded-lg border p-4 text-sm ${
          darkGlass
            ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
            : 'border-emerald-500/30 bg-emerald-500/5'
        }`}
      >
        <div className="flex items-center gap-2 font-semibold">
          <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
          Password updated successfully
        </div>
        <p className={`text-xs ${mutedCls}`}>
          You can now sign in with your email and new password.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-3.5">
      <p className={`text-sm ${mutedCls}`}>
        {step === 'ask'
          ? 'Enter your account email and registered telephone number. We will send a 6-digit code by SMS to your phone only.'
          : `Enter the 6-digit SMS code sent to your telephone number for ${email.trim()} and choose a new password.`}
      </p>

      {step === 'ask' && channels.checked && (
        <div
          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            channels.sms
              ? darkGlass
                ? 'border-sky-400/30 bg-sky-500/10 text-sky-200'
                : 'border-primary/25 bg-primary/5 text-primary'
              : darkGlass
                ? 'border-amber-400/35 bg-amber-500/10 text-amber-200'
                : 'border-amber-500/35 bg-amber-500/10 text-amber-800'
          }`}
        >
          {channels.sms ? (
            <>
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
              <span>
                Codes are delivered <strong>by SMS to your registered telephone number only</strong>.
              </span>
            </>
          ) : (
            <>
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              <span>
                SMS reset is not active yet. Ask your CEO / Administrator to enable <strong>SMS Settings</strong> or reset your password in <strong>People &amp; Access</strong>.
              </span>
            </>
          )}
        </div>
      )}

      {errorMsg && (
        <div
          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            darkGlass
              ? 'border-red-400/40 bg-red-500/15 text-red-200'
              : 'border-destructive/40 bg-destructive/10 text-destructive'
          }`}
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {smsWarning && (
        <div
          className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs ${
            darkGlass
              ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
          }`}
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span>{smsWarning}</span>
        </div>
      )}

      {statusMessage && step === 'code' && (
        <div
          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            darkGlass
              ? 'border-sky-400/35 bg-sky-500/10 text-sky-200'
              : 'border-primary/30 bg-primary/5 text-primary'
          }`}
        >
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {step === 'ask' ? (
        <form onSubmit={requestCode} className="space-y-3.5">
          <label className="block space-y-1.5 text-sm">
            <span className={labelCls}>Email Address</span>
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className={labelCls}>Registered Telephone Number</span>
            <input
              type="tel"
              required
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 055 000 0000 or +233550000000"
              className={inputCls}
            />
          </label>
          <button type="submit" disabled={busy || cooldown > 0} className={primaryBtnCls}>
            {busy ? 'Sending SMS code...' : cooldown > 0 ? `Try again in ${cooldown}s` : requestLabel}
          </button>
        </form>
      ) : (
        <form onSubmit={confirmCode} className="space-y-3.5">
          <label className="block space-y-1.5 text-sm">
            <span className={labelCls}>6-digit SMS Code</span>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className={`${inputCls} font-mono text-base tracking-[0.25em]`}
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className={labelCls}>New Password</span>
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={`${inputCls} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer ${
                  darkGlass ? 'text-slate-400 hover:text-white' : 'text-muted-foreground hover:text-foreground'
                }`}
                aria-label={showNew ? 'Hide password' : 'Show password'}
              >
                {showNew ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {newPassword.length > 0 && (
              <span
                className={`block text-[11px] ${
                  newPassword.length >= 8 ? 'text-emerald-400' : mutedCls
                }`}
              >
                {newPassword.length >= 8
                  ? 'Minimum 8 characters met'
                  : `${8 - newPassword.length} more character${8 - newPassword.length === 1 ? '' : 's'} required`}
              </span>
            )}
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className={labelCls}>Confirm New Password</span>
            <div className="relative">
              <input
                type={showConfirm ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={`${inputCls} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer ${
                  darkGlass ? 'text-slate-400 hover:text-white' : 'text-muted-foreground hover:text-foreground'
                }`}
                aria-label={showConfirm ? 'Hide password' : 'Show password'}
              >
                {showConfirm ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {confirmPassword.length > 0 && newPassword !== confirmPassword && (
              <span className="block text-[11px] text-red-400">Passwords do not match</span>
            )}
          </label>
          <button type="submit" disabled={busy} className={primaryBtnCls}>
            {busy ? 'Updating password...' : submitLabel}
          </button>
          <div className={`flex items-center justify-between pt-1 text-xs ${mutedCls}`}>
            <button
              type="button"
              onClick={() => {
                setStep('ask');
                setCode('');
                setErrorMsg('');
              }}
              className="underline hover:text-white cursor-pointer"
            >
              Change email / phone
            </button>
            <button
              type="button"
              disabled={busy || cooldown > 0}
              onClick={() => void requestCode()}
              className="underline hover:text-white disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function AuthPage() {
  const { user, navigate, setAuthUser, toast } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const [backMode, setBackMode] = useState<'signup' | 'reset'>('signup');
  const [flipped, setFlipped] = useState(false);
  const [signupLocked, setSignupLocked] = useState<boolean>(true);
  const [email, setEmail] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [fullName, setFullName] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showSignupConfirm, setShowSignupConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Google account chooser modal
  const [googleOpen, setGoogleOpen] = useState(false);
  const [googleEmail, setGoogleEmail] = useState('');
  const [selectedGoogleAccount, setSelectedGoogleAccount] = useState<string | null>(null);
  const [googlePassword, setGooglePassword] = useState('');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(REMEMBERED_EMAIL_KEY);
      if (saved) {
        setEmail(saved);
        setRememberMe(true);
      }
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }, []);

  useEffect(() => {
    if (user) {
      navigate(user.needsOnboarding ? '/onboarding' : '/hub', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    api
      .getAuthStatus()
      .then((res) => {
        setSignupLocked(res.signupLocked);
        if (res.signupLocked) {
          setBackMode('reset');
        }
      })
      .catch(() => {
        setSignupLocked(true);
        setBackMode('reset');
      });
  }, []);

  function openBackFace(mode: 'signup' | 'reset') {
    setBackMode(mode);
    setFlipped(true);
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const cleanEmail = email.trim();
      const res = await api.login(cleanEmail, password);
      try {
        if (rememberMe && cleanEmail) {
          window.localStorage.setItem(REMEMBERED_EMAIL_KEY, cleanEmail);
        } else {
          window.localStorage.removeItem(REMEMBERED_EMAIL_KEY);
        }
      } catch {
        // Ignore storage errors
      }
      setAuthUser(res.user);
      toast(`Welcome back, ${res.user.fullName}.`);
      navigate(res.user.needsOnboarding ? '/onboarding' : '/hub', { replace: true });
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    if (signupLocked) {
      toast('Account creation is locked. Ask your administrator / CEO for access.', 'error');
      return;
    }
    if (password.length < 8) {
      toast('Password must be at least 8 characters long.', 'error');
      return;
    }
    if (password !== confirmPassword) {
      toast('Passwords do not match.', 'error');
      return;
    }
    if (!acceptedTerms) {
      toast('Please agree to the Terms & Privacy Policy to continue.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.signup(fullName, email, password);
      setSignupLocked(true);
      setAuthUser(res.user);
      toast('CEO / Administrator account created! Public registration is now locked.');
      navigate('/onboarding', { replace: true });
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleContinue(targetEmail: string, passwordInput?: string) {
    setSubmitting(true);
    try {
      const res = await api.googleSignIn(targetEmail, undefined, passwordInput);
      setGoogleOpen(false);
      setSelectedGoogleAccount(null);
      setGooglePassword('');
      setAuthUser(res.user);
      toast(`Signed in as ${res.user.fullName}.`);
      navigate(res.user.needsOnboarding ? '/onboarding' : '/hub', { replace: true });
    } catch (err) {
      const msg = (err as Error).message;
      if (!passwordInput && msg.toLowerCase().includes('password')) {
        setSelectedGoogleAccount(targetEmail);
      }
      toast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <GlassyAuthStage backLabel="Back to G'GAP website" onBack={() => navigate('/')}>
      <div style={{ perspective: 1400 }}>
        <motion.div
          animate={{ rotateY: flipped ? 180 : 0 }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { duration: 0.72, ease: [0.22, 1, 0.36, 1] }
          }
          style={{ transformStyle: 'preserve-3d' }}
          className="grid grid-cols-1"
        >
          {/* FRONT FACE: SIGN IN */}
          <div
            aria-hidden={flipped}
            style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
            className={`col-start-1 row-start-1 ${flipped ? 'pointer-events-none' : ''}`}
          >
            <GlassyChamferCard>
              <div className="mb-6 space-y-1.5">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  Welcome <span className="text-sky-400">Back</span>
                </h1>
                <p className="text-sm text-slate-300">
                  Enter your credentials to access your secure account
                </p>
              </div>

              <form onSubmit={handleSignIn} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="auth-email" className="block text-xs font-medium text-slate-200">
                    Email Address
                  </label>
                  <div className={DARK_INPUT_WRAP}>
                    <Mail className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="h-full w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none"
                      placeholder="name@company.com"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-slate-200">
                    Password
                  </label>
                  <div className={DARK_INPUT_WRAP}>
                    <Lock className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <input
                      id="auth-password"
                      type={showPass ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="h-full w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPass((s) => !s)}
                      className="flex size-8 shrink-0 items-center justify-center text-slate-400 transition-colors hover:text-white cursor-pointer"
                    >
                      {showPass ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 text-xs">
                  <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="size-4 rounded border-white/25 bg-[#0a1322] accent-sky-400 cursor-pointer"
                    />
                    <span>Remember me</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => openBackFace('reset')}
                    className="font-medium text-sky-400 transition-colors hover:text-sky-300 cursor-pointer whitespace-nowrap"
                  >
                    Forgot password?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#1d75e8] to-[#0ea5e9] px-5 text-sm font-semibold text-white shadow-[0_12px_30px_-8px_rgba(14,165,233,0.7)] transition hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
              </form>

              <div className="my-5 flex items-center gap-3 text-[11px] font-medium tracking-wider text-slate-400">
                <span className="h-px flex-1 bg-white/10" />
                <span>OR CONTINUE WITH</span>
                <span className="h-px flex-1 bg-white/10" />
              </div>

              <button
                type="button"
                onClick={() => setGoogleOpen(true)}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-lg border border-white/15 bg-white/[0.04] px-4 text-sm font-medium text-white transition hover:bg-white/[0.09] cursor-pointer"
              >
                <GoogleMark />
                <span>Continue with Google</span>
              </button>

              <div className="mt-5 space-y-2 text-center text-xs text-slate-400">
                {!signupLocked ? (
                  <p>
                    Don&apos;t have an account?{' '}
                    <button
                      type="button"
                      onClick={() => openBackFace('signup')}
                      className="font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
                    >
                      Sign up
                    </button>
                  </p>
                ) : (
                  <p>
                    Administrator registration locked · Hired staff sign in with issued credentials
                  </p>
                )}

                <p className="flex flex-wrap items-center justify-center gap-2 text-slate-400">
                  <button
                    type="button"
                    onClick={() => navigate('/setup-help')}
                    className="hover:text-slate-200 underline underline-offset-2 cursor-pointer"
                  >
                    Need help signing in?
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => openBackFace('reset')}
                    className="hover:text-slate-200 underline underline-offset-2 cursor-pointer"
                  >
                    Reset password
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => navigate('/recover')}
                    className="hover:text-slate-200 underline underline-offset-2 cursor-pointer"
                  >
                    Admin recovery
                  </button>
                </p>
              </div>
            </GlassyChamferCard>
          </div>

          {/* BACK FACE: CREATE ACCOUNT (when unlocked) OR PASSWORD RESET (when locked or requested) */}
          <div
            aria-hidden={!flipped}
            style={{
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transform: 'rotateY(180deg)',
            }}
            className={`col-start-1 row-start-1 ${!flipped ? 'pointer-events-none' : ''}`}
          >
            <GlassyChamferCard>
              {backMode === 'signup' && !signupLocked ? (
                <>
                  <div className="mb-5 space-y-1.5">
                    <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                      Create <span className="text-sky-400">Account</span>
                    </h2>
                    <p className="text-sm text-slate-300">
                      Set up the primary CEO / Administrator workspace account
                    </p>
                  </div>

                  <form onSubmit={handleSignUp} className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label htmlFor="signup-name" className="block text-xs font-medium text-slate-200">
                        Full Name
                      </label>
                      <div className={DARK_INPUT_WRAP}>
                        <User className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
                        <input
                          id="signup-name"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Kwabena Osei"
                          className="h-full w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="signup-email" className="block text-xs font-medium text-slate-200">
                        Email Address
                      </label>
                      <div className={DARK_INPUT_WRAP}>
                        <Mail className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
                        <input
                          id="signup-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@company.com"
                          className="h-full w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label htmlFor="signup-password" className="block text-xs font-medium text-slate-200">
                          Password
                        </label>
                        <div className={DARK_INPUT_WRAP}>
                          <Lock className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
                          <input
                            id="signup-password"
                            type={showPass ? 'text' : 'password'}
                            required
                            minLength={8}
                            placeholder="Min 8 chars"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="h-full w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            aria-label={showPass ? 'Hide password' : 'Show password'}
                            onClick={() => setShowPass((s) => !s)}
                            className="flex size-7 shrink-0 items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                          >
                            {showPass ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="signup-confirm" className="block text-xs font-medium text-slate-200">
                          Confirm Password
                        </label>
                        <div className={DARK_INPUT_WRAP}>
                          <Lock className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
                          <input
                            id="signup-confirm"
                            type={showSignupConfirm ? 'text' : 'password'}
                            required
                            minLength={8}
                            placeholder="Repeat password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            className="h-full w-full bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            aria-label={showSignupConfirm ? 'Hide password' : 'Show password'}
                            onClick={() => setShowSignupConfirm((s) => !s)}
                            className="flex size-7 shrink-0 items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                          >
                            {showSignupConfirm ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={acceptedTerms}
                        onChange={(e) => setAcceptedTerms(e.target.checked)}
                        className="size-4 rounded border-white/25 bg-[#0a1322] accent-sky-400 cursor-pointer"
                      />
                      <span>
                        I agree to the{' '}
                        <span className="font-medium text-sky-400">Terms &amp; Privacy Policy</span>
                      </span>
                    </label>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#1d75e8] to-[#0ea5e9] px-5 text-sm font-semibold text-white shadow-[0_12px_30px_-8px_rgba(14,165,233,0.7)] transition hover:brightness-110 disabled:opacity-50 cursor-pointer"
                    >
                      <span>{submitting ? 'Creating account...' : 'Create Account'}</span>
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </button>
                  </form>

                  <div className="my-4 flex items-center gap-3 text-[11px] font-medium tracking-wider text-slate-400">
                    <span className="h-px flex-1 bg-white/10" />
                    <span>OR CONTINUE WITH</span>
                    <span className="h-px flex-1 bg-white/10" />
                  </div>

                  <button
                    type="button"
                    onClick={() => setGoogleOpen(true)}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2.5 rounded-lg border border-white/15 bg-white/[0.04] px-4 text-sm font-medium text-white transition hover:bg-white/[0.09] cursor-pointer"
                  >
                    <GoogleMark />
                    <span>Continue with Google</span>
                  </button>

                  <p className="mt-4 text-center text-xs text-slate-400">
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => setFlipped(false)}
                      className="font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
                    >
                      Sign in
                    </button>
                  </p>
                </>
              ) : (
                <>
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-2xl font-bold tracking-tight text-white">
                        Reset <span className="text-sky-400">Password</span>
                      </h2>
                      <p className="mt-1 text-xs text-slate-400">
                        SMS verification to your registered phone number
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFlipped(false)}
                      className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.05] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer whitespace-nowrap"
                    >
                      <ArrowLeft className="size-3.5" />
                      Sign in
                    </button>
                  </div>

                  <PasswordResetFlow
                    initialEmail={email}
                    darkGlass
                    onSuccess={(usedEmail) => {
                      setEmail(usedEmail);
                      setPassword('');
                      setFlipped(false);
                    }}
                  />

                  <p className="mt-4 border-t border-white/10 pt-3 text-center text-xs text-slate-400">
                    Remembered your password?{' '}
                    <button
                      type="button"
                      onClick={() => setFlipped(false)}
                      className="font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
                    >
                      Back to Sign in
                    </button>
                  </p>
                </>
              )}
            </GlassyChamferCard>
          </div>
        </motion.div>
      </div>

      {/* Continue with Google Modal */}
      {googleOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Google workspace sign in"
          onClick={() => {
            setGoogleOpen(false);
            setSelectedGoogleAccount(null);
            setGooglePassword('');
          }}
        >
          <div className="max-h-[90vh] w-full max-w-sm overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <GlassyChamferCard>
              <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                  <GoogleMark />
                  {selectedGoogleAccount ? 'Verify Google Account' : 'Continue with Google'}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setGoogleOpen(false);
                    setSelectedGoogleAccount(null);
                    setGooglePassword('');
                  }}
                  className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Close"
                >
                  <X className="size-4" />
                </button>
              </div>
              {selectedGoogleAccount ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleGoogleContinue(selectedGoogleAccount, googlePassword);
                  }}
                  className="space-y-3.5"
                >
                  <div className="rounded-lg border border-sky-400/25 bg-sky-500/10 px-3 py-2 text-xs text-slate-200">
                    Signing in as <span className="font-semibold text-white">{selectedGoogleAccount}</span>
                  </div>
                  <label className="block space-y-1.5 text-sm">
                    <span className="text-xs font-medium text-slate-200">Account password</span>
                    <input
                      type="password"
                      required
                      autoFocus
                      value={googlePassword}
                      onChange={(e) => setGooglePassword(e.target.value)}
                      placeholder="Enter account password"
                      className="h-11 w-full rounded-lg border border-white/15 bg-[#0a1322]/85 px-3 text-sm text-white placeholder:text-slate-400 focus:border-sky-400 focus:outline-none"
                    />
                  </label>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedGoogleAccount(null);
                        setGooglePassword('');
                      }}
                      className="min-h-[40px] rounded-lg border border-white/15 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 hover:bg-white/[0.08] cursor-pointer"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="min-h-[40px] flex-1 rounded-lg bg-gradient-to-r from-[#1d75e8] to-[#0ea5e9] px-4 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? 'Verifying...' : 'Confirm & sign in'}
                    </button>
                  </div>
                </form>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleGoogleContinue(googleEmail);
                  }}
                  className="space-y-3.5"
                >
                  <label className="block space-y-1.5 text-xs font-medium text-slate-300">
                    <span>Enter your Google / workspace email</span>
                    <input
                      type="email"
                      required
                      autoFocus
                      value={googleEmail}
                      onChange={(e) => setGoogleEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="h-11 w-full rounded-lg border border-white/15 bg-[#0a1322]/85 px-3 text-sm text-white placeholder:text-slate-400 focus:border-sky-400 focus:outline-none"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="min-h-[42px] w-full rounded-lg bg-gradient-to-r from-[#1d75e8] to-[#0ea5e9] px-4 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? 'Continuing...' : 'Continue'}
                  </button>
                </form>
              )}
            </GlassyChamferCard>
          </div>
        </div>
      )}
    </GlassyAuthStage>
  );
}

export function OnboardingPage() {
  return <EmployeeOnboardingForm />;
}

export function RecoverAccessPage() {
  const { navigate } = useApp();
  return (
    <GlassyAuthStage backLabel="Back to sign in" onBack={() => navigate('/auth')}>
      <GlassyChamferCard>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Account &amp; Admin <span className="text-sky-400">Recovery</span>
        </h1>
        <PasswordResetFlow
          submitLabel="Reset password"
          requestLabel="Send recovery code"
          darkGlass
          onSuccess={() => {
            window.setTimeout(() => navigate('/auth', { replace: true }), 1200);
          }}
        />
        <div className="mt-5 border-t border-white/10 pt-3 text-xs text-slate-400">
          Need help? Staff members can also ask their Administrator / CEO to reset their password
          from <strong className="text-slate-200">Users &amp; Access</strong> if SMS is not yet activated.
        </div>
      </GlassyChamferCard>
    </GlassyAuthStage>
  );
}

export function SetPasswordPage() {
  const { navigate } = useApp();
  return (
    <GlassyAuthStage backLabel="Back to sign in" onBack={() => navigate('/auth')}>
      <GlassyChamferCard>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Set Your Staff <span className="text-sky-400">Password</span>
        </h1>
        <PasswordResetFlow
          submitLabel="Save password"
          requestLabel="Send verification code"
          darkGlass
          onSuccess={() => {
            window.setTimeout(() => navigate('/auth', { replace: true }), 1200);
          }}
        />
      </GlassyChamferCard>
    </GlassyAuthStage>
  );
}
