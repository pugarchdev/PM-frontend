import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.tsx';
import {
  Shield,
  Building2,
  Mail,
  Phone,
  Calendar,
  Clock,
  LogOut,
  ArrowLeft,
  CheckCircle2,
  Edit3,
  Check,
  X,
  Lock,
  User as UserIcon,
  AlertCircle,
  Loader2,
  Info,
} from 'lucide-react';

export const ProfileView: React.FC = () => {
  const { currentUser, company, logout, isCEO, updateProfile } = useAuth();
  const navigate = useNavigate();

  // Edit mode state
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [department, setDepartment] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Validation & Feedback state
  const [nameError, setNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Sync form inputs with current user
  useEffect(() => {
    if (currentUser) {
      setName(currentUser.name || '');
      setEmail(currentUser.email || '');
      setPhone(currentUser.phone || '');
      setDepartment(currentUser.department || '');
    }
  }, [currentUser]);

  // Clear feedback after 4 seconds
  useEffect(() => {
    if (feedback?.type === 'success') {
      const timer = setTimeout(() => {
        setFeedback(null);
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [feedback]);

  const getRoleBadgeStyle = (role?: string) => {
    switch (role) {
      case 'CEO':
        return 'bg-accent-soft text-[#F5B7D0] border border-[#A8245B]/45 font-semibold';
      case 'CTO':
        return 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-semibold';
      default:
        return 'bg-surface-subtle text-ink border border-line';
    }
  };

  const formatDate = (dateString?: string | Date | null) => {
    if (!dateString) return 'Not available';
    try {
      const d = new Date(dateString);
      if (isNaN(d.getTime())) return 'Not available';
      return d.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return 'Not available';
    }
  };

  const formatDateTime = (dateString?: string | Date | null) => {
    if (!dateString) return 'Not available';
    try {
      const d = new Date(dateString);
      if (isNaN(d.getTime())) return 'Not available';
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch {
      return 'Not available';
    }
  };

  const handleStartEditing = () => {
    setName(currentUser?.name || '');
    setEmail(currentUser?.email || '');
    setPhone(currentUser?.phone || '');
    setDepartment(currentUser?.department || '');
    setNameError(null);
    setEmailError(null);
    setPhoneError(null);
    setFeedback(null);
    setIsEditing(true);
  };

  const handleCancel = () => {
    setName(currentUser?.name || '');
    setEmail(currentUser?.email || '');
    setPhone(currentUser?.phone || '');
    setDepartment(currentUser?.department || '');
    setNameError(null);
    setEmailError(null);
    setPhoneError(null);
    setFeedback(null);
    setIsEditing(false);
  };

  const validateName = (val: string): boolean => {
    const trimmed = val.trim();
    if (!trimmed) {
      setNameError('Full name is required.');
      return false;
    }
    if (trimmed.length < 2) {
      setNameError('Full name must be at least 2 characters.');
      return false;
    }
    if (trimmed.length > 100) {
      setNameError('Full name must not exceed 100 characters.');
      return false;
    }
    if (/[<>{}]/.test(trimmed)) {
      setNameError('Full name contains invalid characters.');
      return false;
    }
    setNameError(null);
    return true;
  };

  const validateEmail = (val: string): boolean => {
    const trimmed = val.trim();
    if (!trimmed) {
      setEmailError('Email address is required.');
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailError('Please enter a valid email address.');
      return false;
    }
    setEmailError(null);
    return true;
  };

  const validatePhone = (val: string): boolean => {
    const trimmed = val.trim();
    if (trimmed) {
      const digitsOnly = trimmed.replace(/\D/g, '');
      if (digitsOnly.length < 7 || digitsOnly.length > 15) {
        setPhoneError('Phone number must contain 7 to 15 digits.');
        return false;
      }
    }
    setPhoneError(null);
    return true;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const isNameValid = validateName(name);
    const isEmailValid = validateEmail(email);
    const isPhoneValid = validatePhone(phone);

    if (!isNameValid || !isEmailValid || !isPhoneValid) {
      return;
    }

    setIsSaving(true);
    setFeedback(null);

    try {
      const res = await updateProfile({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        department: isCEO ? department.trim() : undefined,
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: 'Profile information updated successfully.',
        });
        setIsEditing(false);
      } else {
        setFeedback({
          type: 'error',
          message: res.error || 'Failed to update profile. Please try again.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'An unexpected error occurred while saving profile.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const initials = (currentUser?.name || currentUser?.email || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'U';

  return (
    <div className="max-w-5xl mx-auto pb-14 space-y-6">
      {/* Top Breadcrumb / Utility Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface border border-line text-xs font-medium text-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </button>

        <div className="flex items-center gap-2.5">
          {!isEditing && (
            <button
              type="button"
              onClick={handleStartEditing}
              className="crest-btn-primary px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit Profile
            </button>
          )}
          <button
            type="button"
            onClick={logout}
            className="px-3.5 py-2 rounded-xl bg-surface hover:bg-rose-500/10 text-muted hover:text-rose-300 border border-line hover:border-rose-500/35 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Profile Header Strip */}
      <div className="crest-surface rounded-xl overflow-hidden">
        <div
          className="h-1.5 w-full"
          style={{
            background: 'linear-gradient(90deg, #4B0E3A 0%, #A8245B 48%, #D84326 82%, #D49446 100%)',
          }}
        />
        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-16 h-16 rounded-2xl p-[1.5px] bg-gradient-to-br from-[#A8245B] via-[#D84326] to-[#D49446] shrink-0 shadow-lg">
              <div className="w-full h-full rounded-[14px] bg-surface-subtle flex items-center justify-center text-lg font-bold text-ink tracking-tight">
                {initials}
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-bold text-ink tracking-tight truncate">
                  {currentUser?.name || 'User Account'}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] ${getRoleBadgeStyle(
                    currentUser?.role,
                  )}`}
                >
                  <Shield className="w-3 h-3" />
                  {currentUser?.role || 'Member'}
                </span>
              </div>
              <p className="text-xs text-muted mt-1 truncate">{currentUser?.email || 'No email'}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-subtle border border-line text-xs text-ink font-medium">
              <Building2 className="w-3.5 h-3.5 text-accent" />
              {company?.name || (currentUser?.isSuperAdmin ? 'Platform Control' : 'Workspace')}
            </span>
            {currentUser?.department && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-subtle border border-line text-xs text-muted">
                {currentUser.department}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Structured Two-Column Settings Rows */}
      <form onSubmit={handleSave} className="divide-y divide-line">
        {/* Row 1: Account Identity */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 py-6">
          <div className="lg:col-span-4 space-y-1.5">
            <h2 className="text-sm font-semibold text-ink tracking-tight flex items-center gap-2">
              <UserIcon className="w-4 h-4 text-accent" />
              Account Identity
            </h2>
            <p className="text-xs text-muted leading-relaxed">
              Your primary display name, login email address, and direct contact number visible across your workspace.
            </p>
          </div>

          <div className="lg:col-span-8">
            <div className="crest-surface rounded-xl p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Full Name */}
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1.5">
                    Full Name
                  </label>
                  {isEditing ? (
                    <>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          if (nameError) validateName(e.target.value);
                        }}
                        onBlur={(e) => validateName(e.target.value)}
                        placeholder="Enter full name"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:border-brand transition-colors"
                      />
                      {nameError && <p className="mt-1.5 text-xs text-rose-400">{nameError}</p>}
                    </>
                  ) : (
                    <div className="px-3.5 py-2.5 rounded-xl bg-surface-subtle/60 border border-line/70 text-sm text-ink">
                      {currentUser?.name || 'Not set'}
                    </div>
                  )}
                </div>

                {/* Email */}
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1.5">
                    Email Address
                  </label>
                  {isEditing ? (
                    <>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (emailError) validateEmail(e.target.value);
                          }}
                          onBlur={(e) => validateEmail(e.target.value)}
                          placeholder="name@company.com"
                          className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:border-brand transition-colors"
                        />
                      </div>
                      {emailError && <p className="mt-1.5 text-xs text-rose-400">{emailError}</p>}
                    </>
                  ) : (
                    <div className="px-3.5 py-2.5 rounded-xl bg-surface-subtle/60 border border-line/70 text-sm text-ink flex items-center gap-2 truncate">
                      <Mail className="w-3.5 h-3.5 text-muted shrink-0" />
                      <span className="truncate">{currentUser?.email || 'Not set'}</span>
                    </div>
                  )}
                </div>

                {/* Phone */}
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1.5">
                    Phone Number
                  </label>
                  {isEditing ? (
                    <>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => {
                            setPhone(e.target.value);
                            if (phoneError) validatePhone(e.target.value);
                          }}
                          onBlur={(e) => validatePhone(e.target.value)}
                          placeholder="+1 (555) 000-0000"
                          className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:border-brand transition-colors"
                        />
                      </div>
                      {phoneError && <p className="mt-1.5 text-xs text-rose-400">{phoneError}</p>}
                    </>
                  ) : (
                    <div className="px-3.5 py-2.5 rounded-xl bg-surface-subtle/60 border border-line/70 text-sm text-ink flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-muted shrink-0" />
                      <span>{currentUser?.phone || 'Not provided'}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Row 2: Organization & Role */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 py-6">
          <div className="lg:col-span-4 space-y-1.5">
            <h2 className="text-sm font-semibold text-ink tracking-tight flex items-center gap-2">
              <Building2 className="w-4 h-4 text-accent" />
              Organization & Role
            </h2>
            <p className="text-xs text-muted leading-relaxed">
              Your assigned workspace role and department. Role permissions are enforced server-side.
            </p>
          </div>

          <div className="lg:col-span-8">
            <div className="crest-surface rounded-xl p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Role (Read-only) */}
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1.5">
                    Assigned Role
                  </label>
                  <div className="px-3.5 py-2.5 rounded-xl bg-surface-subtle/60 border border-line/70 text-sm text-ink flex items-center justify-between gap-2">
                    <span className="font-medium">{currentUser?.role || 'Member'}</span>
                    <Lock className="w-3.5 h-3.5 text-muted shrink-0" />
                  </div>
                </div>

                {/* Department (Editable only for CEO) */}
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1.5">
                    Department
                  </label>
                  {isEditing && isCEO ? (
                    <input
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="e.g. Executive, Engineering"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:border-brand transition-colors"
                    />
                  ) : (
                    <div className="px-3.5 py-2.5 rounded-xl bg-surface-subtle/60 border border-line/70 text-sm text-ink flex items-center justify-between gap-2">
                      <span>{currentUser?.department || 'Not assigned'}</span>
                      {!isCEO && <Lock className="w-3.5 h-3.5 text-muted shrink-0" />}
                    </div>
                  )}
                </div>
              </div>

              {!isCEO && (
                <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-surface-subtle/70 border border-line text-xs text-muted">
                  <Info className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                  <span>
                    Role and department assignments are managed by your organization administrator.
                  </span>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Row 3: Session & Audit Metadata */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 py-6">
          <div className="lg:col-span-4 space-y-1.5">
            <h2 className="text-sm font-semibold text-ink tracking-tight flex items-center gap-2">
              <Clock className="w-4 h-4 text-accent" />
              Account Activity
            </h2>
            <p className="text-xs text-muted leading-relaxed">
              Creation date, most recent profile sync, and active session protection status.
            </p>
          </div>

          <div className="lg:col-span-8">
            <div className="crest-surface rounded-xl p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-3.5 rounded-xl bg-surface-subtle/60 border border-line/70">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                    <Calendar className="w-3.5 h-3.5 text-accent" />
                    Member Since
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-ink">
                    {formatDate(currentUser?.createdAt)}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-surface-subtle/60 border border-line/70">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                    <Clock className="w-3.5 h-3.5 text-accent" />
                    Last Updated
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-ink">
                    {formatDateTime(currentUser?.updatedAt || currentUser?.createdAt)}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-surface-subtle/60 border border-line/70">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                    <Shield className="w-3.5 h-3.5 text-emerald-400" />
                    Security Session
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-emerald-300">
                    Cryptographic HTTP-Only
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Sticky/Bottom Edit Action Bar */}
        {isEditing && (
          <div className="pt-6 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={handleCancel}
              disabled={isSaving}
              className="px-4 py-2.5 rounded-xl bg-surface hover:bg-surface-hover text-muted hover:text-ink text-xs font-semibold flex items-center gap-1.5 border border-line transition-colors cursor-pointer disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" />
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="crest-btn-primary px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Save Changes
                </>
              )}
            </button>
          </div>
        )}
      </form>
    </div>
  );
};
