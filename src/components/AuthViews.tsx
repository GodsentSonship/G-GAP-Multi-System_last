import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Eye, EyeOff, Lock, ShieldCheck, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';

function PasswordResetFlow({
  initialEmail = '',
  submitLabel = 'Change password',
  requestLabel = 'Send code by SMS',
  onSuccess,
}: {
  initialEmail?: string;
  submitLabel?: string;
  requestLabel?: string;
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
      if (res.delivery === 'not_configured' || (!res.smsConfigured && !res.emailConfigured)) {
        setSmsWarning(res.message);
        return;
      }
      setStatusMessage(res.message);
      setStep('code');
      toast(
        res.delivery === 'sms_and_email'
          ? 'Verification code sent via SMS and email.'
          : res.delivery === 'email'
            ? 'Verification code sent to your email.'
            : 'Verification code sent via SMS.'
      );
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
      setErrorMsg('Enter the 6-digit verification code from your SMS.');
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

  if (step === 'done') {
    return (
      <div className="mt-4 space-y-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm">
        <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4 shrink-0" />
          Password updated successfully
        </div>
        <p className="text-xs text-muted-foreground">
          You can now sign in with your email and new password.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-3">
      <p className="text-sm text-muted-foreground">
        {step === 'ask'
          ? "Enter your account email and registered phone number. We'll text you a one-time 6-digit verification code."
          : `Enter the 6-digit SMS code sent for ${email.trim()} and choose a new password.`}
      </p>

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {smsWarning && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span>{smsWarning}</span>
        </div>
      )}

      {statusMessage && step === 'code' && (
        <div className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-primary">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {step === 'ask' ? (
        <form onSubmit={requestCode} className="space-y-3">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Email</span>
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Registered phone number</span>
            <input
              type="tel"
              required
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 055 000 0000 or +233550000000"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={busy || cooldown > 0}
            className="min-h-[42px] w-full rounded-md bg-primary text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            {busy
              ? 'Sending code...'
              : cooldown > 0
                ? `Try again in ${cooldown}s`
                : requestLabel}
          </button>
        </form>
      ) : (
        <form onSubmit={confirmCode} className="space-y-3">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">6-digit SMS code</span>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-base tracking-[0.25em] focus:border-primary focus:outline-none"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">New password</span>
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 pr-10 text-sm focus:border-primary focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label={showNew ? 'Hide password' : 'Show password'}
              >
                {showNew ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {newPassword.length > 0 && (
              <span
                className={`block text-[11px] ${
                  newPassword.length >= 8
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-muted-foreground'
                }`}
              >
                {newPassword.length >= 8
                  ? 'Minimum 8 characters met'
                  : `${8 - newPassword.length} more character${8 - newPassword.length === 1 ? '' : 's'} required`}
              </span>
            )}
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Confirm new password</span>
            <div className="relative">
              <input
                type={showConfirm ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 pr-10 text-sm focus:border-primary focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label={showConfirm ? 'Hide password' : 'Show password'}
              >
                {showConfirm ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {confirmPassword.length > 0 && newPassword !== confirmPassword && (
              <span className="block text-[11px] text-destructive">Passwords do not match</span>
            )}
          </label>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[42px] w-full rounded-md bg-primary text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Updating password...' : submitLabel}
          </button>
          <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
            <button
              type="button"
              onClick={() => {
                setStep('ask');
                setCode('');
                setErrorMsg('');
              }}
              className="underline hover:text-foreground cursor-pointer"
            >
              Change email / phone
            </button>
            <button
              type="button"
              disabled={busy || cooldown > 0}
              onClick={() => void requestCode()}
              className="underline hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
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
  const [tab, setTab] = useState<'signin' | 'signup'>('signin');
  const [signupLocked, setSignupLocked] = useState<boolean>(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Forgot password modal state
  const [resetOpen, setResetOpen] = useState(false);

  // Google account chooser modal
  const [googleOpen, setGoogleOpen] = useState(false);
  const [googleEmail, setGoogleEmail] = useState('');
  const [selectedGoogleAccount, setSelectedGoogleAccount] = useState<string | null>(null);
  const [googlePassword, setGooglePassword] = useState('');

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
        if (res.signupLocked) setTab('signin');
      })
      .catch(() => {
        setSignupLocked(true);
      });
  }, []);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.login(email, password);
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-sidebar px-4 py-8">
      <div className="mb-4 w-full max-w-md">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-1.5 text-sm text-sidebar-foreground/80 hover:text-sidebar-foreground cursor-pointer"
        >
          <ArrowLeft className="size-4" />
          Back to G'GAP website
        </button>
      </div>

      <div className="w-full max-w-md rounded-xl border border-border bg-card text-card-foreground shadow-xl">
        <div className="space-y-1.5 p-5 sm:p-6">
          <h1 className="text-2xl font-semibold tracking-tight">G'GAP Multi-System</h1>
          <p className="text-sm text-muted-foreground">
            Multi-business management for Ghanaian enterprises.
          </p>
        </div>

        <div className="p-5 pt-0 sm:p-6 sm:pt-0">
          {signupLocked ? (
            <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-border bg-muted/50 px-3.5 py-2.5 text-xs text-muted-foreground">
              <Lock className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <span>
                <strong className="text-foreground">Create account locked.</strong> An Administrator / CEO account is already registered. Hired staff should sign in with their issued default credentials.
              </span>
            </div>
          ) : (
            <div className="mb-4 grid w-full grid-cols-2 rounded-lg bg-muted p-1 text-muted-foreground">
              <button
                type="button"
                onClick={() => setTab('signin')}
                className={`min-h-[36px] rounded-md px-3 py-1 text-sm font-medium transition-all cursor-pointer ${
                  tab === 'signin'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'hover:text-foreground'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => setTab('signup')}
                className={`min-h-[36px] rounded-md px-3 py-1 text-sm font-medium transition-all cursor-pointer ${
                  tab === 'signup'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'hover:text-foreground'
                }`}
              >
                Setup CEO account
              </button>
            </div>
          )}

          {tab === 'signin' ? (
            <form onSubmit={handleSignIn} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="auth-email" className="text-sm font-medium">
                  Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  placeholder="name@company.com"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="auth-password" className="text-sm font-medium">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPass ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="flex h-11 w-full rounded-md border border-input bg-background px-3 pr-11 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <button
                    type="button"
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPass((s) => !s)}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showPass ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Signing in...' : 'Sign in'}
              </button>

              <div className="text-right">
                <button
                  type="button"
                  onClick={() => setResetOpen(true)}
                  className="text-sm text-primary underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
            </form>
          ) : !signupLocked ? (
            <form onSubmit={handleSignUp} className="space-y-4">
              <div className="rounded-md border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-foreground">
                The first account created becomes the system <strong>CEO / Administrator</strong> and immediately locks public registration.
              </div>
              <div className="space-y-1.5">
                <label htmlFor="signup-name" className="text-sm font-medium">
                  Full name
                </label>
                <input
                  id="signup-name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                  placeholder="e.g. Kwabena Osei"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="signup-email" className="text-sm font-medium">
                  Email
                </label>
                <input
                  id="signup-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="signup-password" className="text-sm font-medium">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="signup-password"
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="flex h-11 w-full rounded-md border border-input bg-background px-3 pr-11 text-sm"
                  />
                  <button
                    type="button"
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPass((s) => !s)}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showPass ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Creating account...' : 'Create account'}
              </button>
            </form>
          ) : null}

          <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>

          <button
            type="button"
            onClick={() => setGoogleOpen(true)}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium shadow-sm hover:bg-secondary cursor-pointer"
          >
            Continue with Google
          </button>

          <p className="mt-4 text-center text-sm text-muted-foreground">
            <button
              type="button"
              onClick={() => navigate('/setup-help')}
              className="underline hover:text-foreground cursor-pointer"
            >
              Need help signing in?
            </button>
            {' · '}
            <button
              type="button"
              onClick={() => navigate('/recover')}
              className="underline hover:text-foreground cursor-pointer"
            >
              Lost administrator access?
            </button>
          </p>
        </div>
      </div>

      {/* Reset Password Modal */}
      {resetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Reset your password"
          onClick={() => setResetOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-lg font-semibold">Reset your password</h2>
              <button
                type="button"
                onClick={() => setResetOpen(false)}
                className="p-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>
            <PasswordResetFlow
              initialEmail={email}
              onSuccess={(usedEmail) => {
                setEmail(usedEmail);
                setPassword('');
                setResetOpen(false);
              }}
            />
          </div>
        </div>
      )}

      {/* Continue with Google Modal */}
      {googleOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-lg font-semibold">
                {selectedGoogleAccount ? 'Verify Google Account' : 'Choose a Google Account'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setGoogleOpen(false);
                  setSelectedGoogleAccount(null);
                  setGooglePassword('');
                }}
                className="p-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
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
                className="space-y-3"
              >
                <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs">
                  Signing in as <span className="font-semibold text-foreground">{selectedGoogleAccount}</span>
                </div>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Account password</span>
                  <input
                    type="password"
                    required
                    autoFocus
                    value={googlePassword}
                    onChange={(e) => setGooglePassword(e.target.value)}
                    placeholder="Enter account password"
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                </label>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGoogleAccount(null);
                      setGooglePassword('');
                    }}
                    className="min-h-[40px] rounded-md border border-input px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="min-h-[40px] flex-1 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground cursor-pointer"
                  >
                    {submitting ? 'Verifying...' : 'Confirm & sign in'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGoogleAccount('godsentbuz@gmail.com');
                      setGooglePassword('');
                    }}
                    className="flex w-full items-center gap-3 rounded-lg border border-border p-3 text-left hover:bg-secondary cursor-pointer"
                  >
                    <span className="flex size-9 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                      AP
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">ALFRED PRINCE GADZETI</div>
                      <div className="truncate text-xs text-muted-foreground">godsentbuz@gmail.com</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGoogleAccount('godfredegyir100@gmail.com');
                      setGooglePassword('');
                    }}
                    className="flex w-full items-center gap-3 rounded-lg border border-border p-3 text-left hover:bg-secondary cursor-pointer"
                  >
                    <span className="flex size-9 items-center justify-center rounded-full bg-secondary text-xs font-bold text-foreground">
                      GE
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">GODFRED EGYIR</div>
                      <div className="truncate text-xs text-muted-foreground">godfredegyir100@gmail.com</div>
                    </div>
                  </button>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleGoogleContinue(googleEmail);
                  }}
                  className="space-y-2 border-t border-border pt-3"
                >
                  <label className="block text-xs font-medium text-muted-foreground">
                    Or sign up with a new Google email
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="email"
                      required
                      value={googleEmail}
                      onChange={(e) => setGoogleEmail(e.target.value)}
                      placeholder="you@gmail.com"
                      className="h-9 flex-1 rounded-md border border-input bg-background px-3 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Continue
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function OnboardingPage() {
  const { user, navigate, refreshWorkspace, toast } = useApp();
  const [phone, setPhone] = useState(user?.phone || '');
  const [region, setRegion] = useState(user?.region || 'Central');
  const [district, setDistrict] = useState(user?.district || 'Ekumfi');
  const [gps, setGps] = useState(user?.ghanaPostGps || '');
  const [saving, setSaving] = useState(false);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateProfile({ phone, region, district, ghanaPostGps: gps });
      await refreshWorkspace();
      toast('Profile completed!');
      navigate('/hub', { replace: true });
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-sidebar px-4 py-10">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl">
        <h1 className="text-2xl font-semibold">Complete your profile</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Welcome, {user?.fullName}. Add your contact and Ghana Post GPS details.
        </p>
        <form onSubmit={saveProfile} className="mt-5 space-y-4">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Phone number</span>
            <input
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="024 000 0000"
              className="h-11 w-full rounded-md border border-input bg-background px-3"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Region</span>
              <input
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="h-11 w-full rounded-md border border-input bg-background px-3"
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">District</span>
              <input
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="h-11 w-full rounded-md border border-input bg-background px-3"
              />
            </label>
          </div>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Ghana Post GPS</span>
            <input
              value={gps}
              onChange={(e) => setGps(e.target.value)}
              placeholder="e.g. CF-1003-1003"
              className="h-11 w-full rounded-md border border-input bg-background px-3 font-mono"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] w-full rounded-md bg-primary text-sm font-medium text-primary-foreground cursor-pointer"
          >
            {saving ? 'Saving...' : 'Continue to workspace'}
          </button>
        </form>
      </div>
    </div>
  );
}

export function RecoverAccessPage() {
  const { navigate } = useApp();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-sidebar px-4 py-10">
      <div className="mb-4 w-full max-w-md">
        <button
          type="button"
          onClick={() => navigate('/auth')}
          className="inline-flex items-center gap-1.5 text-sm text-sidebar-foreground/80 hover:text-sidebar-foreground cursor-pointer"
        >
          <ArrowLeft className="size-4" />
          Back to sign in
        </button>
      </div>
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl">
        <h1 className="text-xl font-semibold text-foreground">Account &amp; Admin Access Recovery</h1>
        <PasswordResetFlow
          submitLabel="Reset password"
          requestLabel="Send recovery code by SMS"
          onSuccess={() => {
            window.setTimeout(() => navigate('/auth', { replace: true }), 1200);
          }}
        />
        <div className="mt-5 border-t border-border pt-3 text-xs text-muted-foreground">
          Need help? Staff members can also ask their Administrator / CEO to reset their password
          from <strong>Users &amp; Access</strong> if SMS is not yet activated.
        </div>
      </div>
    </div>
  );
}

export function SetPasswordPage() {
  const { navigate } = useApp();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-sidebar px-4 py-10">
      <div className="mb-4 w-full max-w-md">
        <button
          type="button"
          onClick={() => navigate('/auth')}
          className="inline-flex items-center gap-1.5 text-sm text-sidebar-foreground/80 hover:text-sidebar-foreground cursor-pointer"
        >
          <ArrowLeft className="size-4" />
          Back to sign in
        </button>
      </div>
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl">
        <h1 className="text-xl font-semibold text-foreground">Set Your Staff Password</h1>
        <PasswordResetFlow
          submitLabel="Save password"
          requestLabel="Send verification code"
          onSuccess={() => {
            window.setTimeout(() => navigate('/auth', { replace: true }), 1200);
          }}
        />
      </div>
    </div>
  );
}
