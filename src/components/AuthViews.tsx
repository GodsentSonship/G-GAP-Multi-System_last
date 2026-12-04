import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';

export function AuthPage() {
  const { user, navigate, setAuthUser, toast } = useApp();
  const [tab, setTab] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Forgot password modal state
  const [resetOpen, setResetOpen] = useState(false);
  const [resetStep, setResetStep] = useState<'ask' | 'code'>('ask');
  const [resetEmail, setResetEmail] = useState('');
  const [resetPhone, setResetPhone] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [demoHint, setDemoHint] = useState('');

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
    setSubmitting(true);
    try {
      const res = await api.signup(fullName, email, password);
      setAuthUser(res.user);
      toast('Account created! Complete your profile to get started.');
      navigate('/onboarding', { replace: true });
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.requestReset(resetEmail, resetPhone);
      setDemoHint(res.demoHint);
      setResetStep('code');
      toast('6-digit SMS verification code sent.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmReset(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast('Use at least 8 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast('Passwords do not match.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await api.confirmReset(resetEmail, resetCode, newPassword);
      toast('Password changed. You can sign in now with your new password.');
      setResetOpen(false);
      setResetStep('ask');
      setResetCode('');
      setNewPassword('');
      setConfirmPassword('');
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
              Create account
            </button>
          </div>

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
          ) : (
            <form onSubmit={handleSignUp} className="space-y-4">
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
          )}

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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-lg font-semibold">Reset your password</h2>
              <button
                type="button"
                onClick={() => setResetOpen(false)}
                className="p-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              {resetStep === 'ask'
                ? "Enter your email and the phone number on your account. We'll text you a code."
                : 'Enter the 6-digit code from the SMS and choose a new password.'}
            </p>
            {demoHint && resetStep === 'code' && (
              <div className="mt-3 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-primary">
                {demoHint}
              </div>
            )}
            {resetStep === 'ask' ? (
              <form onSubmit={handleRequestReset} className="mt-4 space-y-3">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Email</span>
                  <input
                    type="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3"
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Phone number</span>
                  <input
                    required
                    value={resetPhone}
                    onChange={(e) => setResetPhone(e.target.value)}
                    placeholder="e.g. 055 680 4408"
                    className="h-10 w-full rounded-md border border-input bg-background px-3"
                  />
                </label>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] w-full rounded-md bg-primary text-sm font-medium text-primary-foreground cursor-pointer"
                >
                  {submitting ? 'Sending...' : 'Send code by SMS'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleConfirmReset} className="mt-4 space-y-3">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">6-digit code</span>
                  <input
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value.replace(/\D/g, ''))}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono"
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">New password</span>
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3"
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Confirm password</span>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3"
                  />
                </label>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] w-full rounded-md bg-primary text-sm font-medium text-primary-foreground cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Change password'}
                </button>
                <button
                  type="button"
                  onClick={() => setResetStep('ask')}
                  className="w-full text-sm text-muted-foreground underline cursor-pointer"
                >
                  Didn't get a code? Send again
                </button>
              </form>
            )}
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
    <div className="flex min-h-screen items-center justify-center bg-sidebar px-4 py-10">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl space-y-4">
        <h1 className="text-xl font-semibold">Administrator Access Recovery</h1>
        <p className="text-sm text-muted-foreground">
          Use the Forgot Password SMS recovery flow on the sign-in page with the registered administrator email and phone number (`0556804408`).
        </p>
        <button
          type="button"
          onClick={() => navigate('/auth')}
          className="min-h-[42px] w-full rounded-md bg-primary text-sm font-medium text-primary-foreground cursor-pointer"
        >
          Back to sign in
        </button>
      </div>
    </div>
  );
}

export function SetPasswordPage() {
  const { navigate, toast } = useApp();
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'request' | 'confirm'>('request');
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);

  async function requestCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.requestReset(email, phone);
      setHint(res.demoHint);
      setStep('confirm');
      toast('Verification code sent.');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.confirmReset(email, code, password);
      toast('Password set! You can now sign in.');
      navigate('/auth', { replace: true });
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-sidebar px-4 py-10">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl space-y-4">
        <h1 className="text-xl font-semibold">Set Your Staff Password</h1>
        <p className="text-sm text-muted-foreground">
          Activate your G&apos;GAP account by verifying your staff email and phone number.
        </p>
        {hint && step === 'confirm' && (
          <div className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-primary">
            {hint}
          </div>
        )}
        {step === 'request' ? (
          <form onSubmit={requestCode} className="space-y-3">
            <input
              type="email"
              required
              placeholder="Staff email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
            />
            <input
              required
              placeholder="Registered phone number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] w-full rounded-md bg-primary text-sm font-medium text-primary-foreground cursor-pointer"
            >
              {busy ? 'Sending...' : 'Send verification code'}
            </button>
          </form>
        ) : (
          <form onSubmit={savePassword} className="space-y-3">
            <input
              required
              placeholder="6-digit SMS code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="h-11 w-full rounded-md border border-input bg-background px-3 font-mono text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="Choose password (8+ chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] w-full rounded-md bg-primary text-sm font-medium text-primary-foreground cursor-pointer"
            >
              {busy ? 'Saving...' : 'Save password'}
            </button>
          </form>
        )}
        <button
          type="button"
          onClick={() => navigate('/auth')}
          className="w-full text-sm text-muted-foreground underline cursor-pointer"
        >
          Back to sign in
        </button>
      </div>
    </div>
  );
}
