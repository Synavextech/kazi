import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Briefcase,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  FileUp,
  Globe2,
  GraduationCap,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
  UserPlus
} from 'lucide-react';
import { api } from '../lib/api';
import {
  ALL_COUNTRIES,
  GLOBAL_ACADEMIC_LEVELS,
  PREFERRED_COUNTRY_ANY,
  applyCountryDialCode
} from '../lib/countries';
import { useAuthStore } from '../store/useAuthStore';

function getDefaultRouteForRole(role) {
  if (role === 'admin') return '/admin';
  if (role === 'employer') return '/hiring';
  return '/dashboard';
}

function resolvePostAuthDestination(role, requestedFrom) {
  const fallback = getDefaultRouteForRole(role);
  if (!requestedFrom || typeof requestedFrom !== 'string') return fallback;
  if (requestedFrom.startsWith('/admin') && role !== 'admin') return fallback;
  if (requestedFrom.startsWith('/dashboard') && role !== 'applicant') return fallback;
  return requestedFrom;
}

export function AuthPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlMode = searchParams.get('mode');
  const urlToken = searchParams.get('token') || '';

  const initialView = ['login', 'register', 'forgot', 'reset'].includes(urlMode)
    ? urlMode
    : 'login';
  const [view, setView] = useState(initialView);

  const navigate = useNavigate();
  const location = useLocation();
  const { authenticated, user, login, register, loading, error, clearError } = useAuthStore();

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Register state
  const [accountType, setAccountType] = useState('applicant');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [country, setCountry] = useState('United States');
  const [phoneNumber, setPhoneNumber] = useState('+1 ');
  const [password, setPassword] = useState('');
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [academicLevel, setAcademicLevel] = useState('');
  const [targetRegion, setTargetRegion] = useState(PREFERRED_COUNTRY_ANY);
  const [preferredCity, setPreferredCity] = useState('');
  const [qualFiles, setQualFiles] = useState([]);

  // Forgot & Reset Password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetToken, setResetToken] = useState(urlToken);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  const [localError, setLocalError] = useState('');
  const [localSuccess, setLocalSuccess] = useState('');

  useEffect(() => {
    const paramMode = searchParams.get('mode');
    const paramToken = searchParams.get('token');
    if (paramMode && ['login', 'register', 'forgot', 'reset'].includes(paramMode)) {
      setView(paramMode);
    }
    if (paramToken) {
      setResetToken(paramToken);
    }
  }, [searchParams]);

  useEffect(() => {
    if (authenticated && user) {
      const target = resolvePostAuthDestination(user.role, location.state?.from);
      navigate(target, { replace: true });
    }
  }, [authenticated, user, navigate, location.state]);

  function switchView(next) {
    setView(next);
    setLocalError('');
    setLocalSuccess('');
    clearError();
    const nextParams = new URLSearchParams();
    nextParams.set('mode', next);
    if (next === 'reset' && resetToken) {
      nextParams.set('token', resetToken);
    }
    setSearchParams(nextParams);
  }

  function handleCountryChange(nextCountry) {
    setPhoneNumber((prevPhone) => applyCountryDialCode(prevPhone, nextCountry, country));
    setCountry(nextCountry);
  }

  async function handleLogin(e) {
    e.preventDefault();
    setLocalError('');
    setLocalSuccess('');
    try {
      const signedIn = await login(loginEmail, loginPassword);
      const target = resolvePostAuthDestination(signedIn?.role, location.state?.from);
      navigate(target, { replace: true });
    } catch (err) {
      setLocalError(err.message);
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    setLocalError('');
    setLocalSuccess('');

    const formData = new FormData();
    formData.append('account_type', accountType);
    formData.append('full_name', fullName.trim());
    formData.append('email', email.trim());
    formData.append('country', country.trim());
    formData.append('phone_number', phoneNumber.trim());
    formData.append('password', password);
    if (accountType === 'applicant') {
      if (academicLevel) formData.append('academic_level', academicLevel);
      if (targetRegion) formData.append('target_region', targetRegion);
      if (preferredCity.trim()) formData.append('preferred_city', preferredCity.trim());
      for (const file of qualFiles) {
        formData.append('qualification_document', file);
      }
    }

    try {
      const created = await register(formData);
      navigate(getDefaultRouteForRole(created?.role), { replace: true });
    } catch (err) {
      setLocalError(err.message);
    }
  }

  async function handleForgotPassword(e) {
    e.preventDefault();
    setLocalError('');
    setLocalSuccess('');
    setResetBusy(true);
    try {
      const res = await api.post('/api/auth/forgot-password', { email: forgotEmail.trim() });
      setLocalSuccess(
        res.message || 'If an account exists for that email, a password reset link and code have been sent.'
      );
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setResetBusy(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    setLocalError('');
    setLocalSuccess('');

    if (newPassword !== confirmPassword) {
      setLocalError('Passwords do not match. Please confirm your new password.');
      return;
    }

    setResetBusy(true);
    try {
      const res = await api.post('/api/auth/reset-password', {
        token: resetToken.trim(),
        new_password: newPassword
      });
      setResetToken('');
      setNewPassword('');
      setConfirmPassword('');
      setView('login');
      setSearchParams({ mode: 'login' });
      setLocalSuccess(res.message || 'Your password has been updated. You can now log in.');
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setResetBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-6">
      <div className="mx-auto max-w-xl">
        <div className="card p-6 sm:p-8 shadow-sm">
          {/* Feedback Banners */}
          {(localError || error) && (
            <div className="mb-4 rounded-lg border border-coral/40 bg-coral-soft px-3.5 py-2.5 text-xs text-coral">
              {localError || error}
            </div>
          )}

          {localSuccess && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-teal/30 bg-teal-soft px-3.5 py-2.5 text-xs text-teal">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{localSuccess}</span>
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 1: SINGLE-VIEW LOGIN (Create Account Button Above Heading) */}
          {/* =============================================================== */}
          {view === 'login' && (
            <div className="space-y-5">
              {/* Create Account CTA positioned above Login heading */}
              <div className="flex flex-col gap-3 rounded-xl border border-subtle bg-main p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-xs font-bold text-primary">New to HireMeToday?</div>
                  <p className="text-[11px] text-muted">
                    Create your global candidate or employer account in under a minute.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchView('register')}
                  className="btn-primary shrink-0 px-4 py-2 text-xs"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Create Account
                </button>
              </div>

              <div className="border-t border-subtle pt-5">
                <h1 className="text-lg font-bold text-primary">I have an account &mdash; Login</h1>
                <p className="mt-1 text-xs text-muted">
                  Enter your email and password to access your HireMeToday account.
                </p>
              </div>

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-primary">Email Address</label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
                    <input
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="input-field pl-9"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-primary">Password</label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotEmail(loginEmail);
                        switchView('forgot');
                      }}
                      className="text-xs font-semibold text-teal hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
                    <input
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="input-field pl-9 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((v) => !v)}
                      className="absolute right-2.5 top-2.5 rounded-md p-1 text-muted hover:text-primary transition"
                      aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    >
                      {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button type="submit" disabled={loading} className="btn-secondary w-full py-2.5">
                  {loading ? 'Signing In...' : 'Login to HireMeToday'}
                </button>
              </form>
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 2: CONDITIONAL FORGOT PASSWORD VIEW                        */}
          {/* =============================================================== */}
          {view === 'forgot' && (
            <div className="space-y-5">
              <button
                type="button"
                onClick={() => switchView('login')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Login
              </button>

              <div>
                <h1 className="text-lg font-bold text-primary">Reset Your Password</h1>
                <p className="mt-1 text-xs text-muted">
                  Enter the email address associated with your HireMeToday account and we will send
                  you a password reset link and verification code.
                </p>
              </div>

              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-primary">Account Email Address</label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
                    <input
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="input-field pl-9"
                    />
                  </div>
                </div>

                <button type="submit" disabled={resetBusy} className="btn-primary w-full py-2.5 text-xs">
                  <KeyRound className="h-3.5 w-3.5" />
                  {resetBusy ? 'Sending Reset Instructions...' : 'Send Reset Link & Code'}
                </button>
              </form>

              <div className="border-t border-subtle pt-4 text-center">
                <button
                  type="button"
                  onClick={() => switchView('reset')}
                  className="text-xs font-semibold text-teal hover:underline"
                >
                  Already have a reset code? Enter it to set a new password
                </button>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 3: CONDITIONAL SET NEW PASSWORD VIEW                       */}
          {/* =============================================================== */}
          {view === 'reset' && (
            <div className="space-y-5">
              <button
                type="button"
                onClick={() => switchView('login')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Login
              </button>

              <div>
                <h1 className="text-lg font-bold text-primary">Create a New Password</h1>
                <p className="mt-1 text-xs text-muted">
                  Enter the reset code sent to your email and choose a strong new password.
                </p>
              </div>

              <form onSubmit={handleResetPassword} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-primary">Reset Code *</label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
                    <input
                      type="text"
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Paste reset code from your email"
                      className="input-field pl-9 font-mono text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-primary">New Password (min 8 chars) *</label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      className="input-field pl-9 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      className="absolute right-2.5 top-2.5 rounded-md p-1 text-muted hover:text-primary transition"
                      aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                    >
                      {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-primary">Confirm New Password *</label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="input-field pl-9 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      className="absolute right-2.5 top-2.5 rounded-md p-1 text-muted hover:text-primary transition"
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    >
                      {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button type="submit" disabled={resetBusy} className="btn-primary w-full py-2.5 text-xs">
                  {resetBusy ? 'Updating Password...' : 'Update Password'}
                </button>
              </form>
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 4: SINGLE-VIEW CREATE ACCOUNT                              */}
          {/* =============================================================== */}
          {view === 'register' && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-subtle pb-4">
                <div>
                  <h1 className="text-lg font-bold text-primary">Create Your HireMeToday Account</h1>
                  <p className="mt-0.5 text-xs text-muted">
                    Choose your account type and complete the required details below.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchView('login')}
                  className="text-xs font-semibold text-teal hover:underline"
                >
                  I have an account &mdash; Login
                </button>
              </div>

              {/* Account Role Selection (Applicant vs Employer) */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setAccountType('applicant')}
                  className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                    accountType === 'applicant'
                      ? 'border-teal bg-teal-soft/60'
                      : 'border-subtle bg-main hover:border-teal/50'
                  }`}
                >
                  <Briefcase className="h-4 w-4 shrink-0 text-teal" />
                  <div>
                    <div className="text-xs font-bold text-primary">Job Seeker</div>
                    <div className="text-[10px] text-muted">Apply &amp; track global jobs</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setAccountType('employer')}
                  className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                    accountType === 'employer'
                      ? 'border-teal bg-teal-soft/60'
                      : 'border-subtle bg-main hover:border-teal/50'
                  }`}
                >
                  <Building2 className="h-4 w-4 shrink-0 text-coral" />
                  <div>
                    <div className="text-xs font-bold text-primary">Employer</div>
                    <div className="text-[10px] text-muted">Hire vetted global talent</div>
                  </div>
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-primary">
                    {accountType === 'employer' ? 'Contact or Organization Name *' : 'Full Name *'}
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={accountType === 'employer' ? 'Your name or company name' : 'Your full legal name'}
                      className="input-field pl-9"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-primary">Email Address *</label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="input-field pl-9"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-primary">Country *</label>
                  <div className="relative">
                    <Globe2 className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
                    <select
                      required
                      value={country}
                      onChange={(e) => handleCountryChange(e.target.value)}
                      className="input-field pl-9"
                    >
                      {ALL_COUNTRIES.map((c) => (
                        <option key={c.code} value={c.name}>
                          {c.name} ({c.dialCode})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-primary">Phone Number *</label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
                    <input
                      type="tel"
                      required
                      minLength={6}
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="+1 415 555 0199"
                      className="input-field pl-9"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-primary">Password (min 8 chars) *</label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
                    <input
                      type={showRegisterPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a strong password"
                      className="input-field pl-9 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegisterPassword((v) => !v)}
                      className="absolute right-2.5 top-2.5 rounded-md p-1 text-muted hover:text-primary transition"
                      aria-label={showRegisterPassword ? 'Hide password' : 'Show password'}
                    >
                      {showRegisterPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Candidate-only optional details */}
              {accountType === 'applicant' && (
                <div className="rounded-xl border border-subtle bg-main p-4 space-y-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-teal">
                    <GraduationCap className="h-4 w-4" />
                    Optional Qualification Details (For Global Job Matching)
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-muted">Education Level</label>
                      <select
                        value={academicLevel}
                        onChange={(e) => setAcademicLevel(e.target.value)}
                        className="input-field"
                      >
                        <option value="">Select education level (optional)</option>
                        {GLOBAL_ACADEMIC_LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl}>{lvl}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted">Preferred Country of Work</label>
                      <select
                        value={targetRegion}
                        onChange={(e) => setTargetRegion(e.target.value)}
                        className="input-field"
                      >
                        <option value={PREFERRED_COUNTRY_ANY}>{PREFERRED_COUNTRY_ANY}</option>
                        {ALL_COUNTRIES.map((c) => (
                          <option key={c.code} value={c.name}>{c.name}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted">Preferred City / Location</label>
                      <input
                        type="text"
                        value={preferredCity}
                        onChange={(e) => setPreferredCity(e.target.value)}
                        placeholder="e.g. New York, London, Dubai, Sydney"
                        className="input-field"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">
                      Upload Qualification Document(s) (CV, Certificate, Trade License — optional)
                    </label>
                    <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-subtle bg-surface px-4 py-3 text-xs text-muted hover:border-teal hover:text-primary transition">
                      <FileUp className="h-4 w-4 text-teal" />
                      <span>
                        {qualFiles.length > 0
                          ? `${qualFiles.length} file(s) selected: ${qualFiles.map((f) => f.name).join(', ')}`
                          : 'Click to upload PDF, DOCX, JPG, or PNG'}
                      </span>
                      <input
                        type="file"
                        multiple
                        accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"
                        onChange={(e) => setQualFiles(Array.from(e.target.files || []))}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              )}

              <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
                {loading ? 'Creating Account...' : 'Complete Registration'}
              </button>

              <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-teal" />
                Protected with encrypted account security and private document storage
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
