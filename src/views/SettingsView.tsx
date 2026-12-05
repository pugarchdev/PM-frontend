import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.tsx';
import { apiSend } from '../lib/api.ts';
import { evaluatePassword } from '../lib/passwordValidation.ts';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  Shield,
} from 'lucide-react';

export const SettingsView: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser, isSuperAdmin } = useAuth();
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [pushAlerts, setPushAlerts] = useState(true);
  const [savedNotice, setSavedNotice] = useState(false);

  // Password Change with 6-Digit Email OTP State
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [pwFeedback, setPwFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const passwordState = useMemo(() => evaluatePassword(newPassword), [newPassword]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleSave = () => {
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleSendOtp = async () => {
    if (sendingOtp || resendCooldown > 0) return;
    setSendingOtp(true);
    setPwFeedback(null);
    try {
      const res = await apiSend<{ success: boolean; message: string }>(
        '/api/auth/change-password/send-otp',
        'POST'
      );
      setOtpSent(true);
      setResendCooldown(60);
      setPwFeedback({
        type: 'success',
        text: res.message || 'A 6-digit verification code has been sent to your email.',
      });
    } catch (err: any) {
      if (err?.data?.remainingSeconds) {
        setResendCooldown(Number(err.data.remainingSeconds) || 60);
      }
      setPwFeedback({
        type: 'error',
        text: err?.message || 'Failed to send verification code.',
      });
    } finally {
      setSendingOtp(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (updatingPassword) return;
    setPwFeedback(null);

    const cleanCode = otpCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setPwFeedback({
        type: 'error',
        text: 'Please enter the 6-digit verification code sent to your email.',
      });
      return;
    }

    if (!passwordState.allSatisfied) {
      setPwFeedback({
        type: 'error',
        text: 'New password does not meet all security requirements.',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPwFeedback({
        type: 'error',
        text: 'Passwords do not match. Please ensure both fields are identical.',
      });
      return;
    }

    setUpdatingPassword(true);
    try {
      const res = await apiSend<{ success: boolean; message: string }>(
        '/api/auth/change-password',
        'POST',
        {
          code: cleanCode,
          newPassword,
          confirmPassword,
        }
      );
      setOtpCode('');
      setNewPassword('');
      setConfirmPassword('');
      setOtpSent(false);
      setResendCooldown(0);
      setPwFeedback({
        type: 'success',
        text: res.message || 'Your password has been updated successfully.',
      });
    } catch (err: any) {
      setPwFeedback({
        type: 'error',
        text: err?.message || 'Failed to update password.',
      });
    } finally {
      setUpdatingPassword(false);
    }
  };

  const backTarget = isSuperAdmin ? '/super-admin/companies' : '/dashboard';

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-line">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(backTarget)}
            className="p-2 rounded-xl bg-white border border-line-strong text-muted hover:text-ink transition-colors cursor-pointer"
            title={isSuperAdmin ? 'Back to Companies' : 'Back to Dashboard'}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display text-2xl font-bold text-ink">
              {isSuperAdmin ? 'SuperAdmin Settings' : 'User Settings'}
            </h1>
            <p className="text-xs text-muted">
              {isSuperAdmin
                ? 'Manage platform account security and password'
                : 'Manage preferences, notifications, and security'}
            </p>
          </div>
        </div>
      </div>

      {/* Account & Security Card */}
      <div className="bg-white rounded-3xl border border-line shadow-xs p-6 sm:p-8 space-y-6">
        {/* Notifications Section (Tenant users only) */}
        {!isSuperAdmin && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold text-ink flex items-center gap-2">
              <Bell className="w-4 h-4 text-accent" />
              Notification Preferences
            </h2>
            <div className="space-y-3">
              <label className="flex items-center justify-between p-3.5 rounded-2xl bg-surface-subtle border border-line cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-ink">Email Notifications</div>
                  <div className="text-[11px] text-muted">
                    Receive email alerts for project risks, blockers, and approvals
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={emailAlerts}
                  onChange={(e) => setEmailAlerts(e.target.checked)}
                  className="w-4 h-4 accent-accent rounded cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between p-3.5 rounded-2xl bg-surface-subtle border border-line cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-ink">Push Notifications</div>
                  <div className="text-[11px] text-muted">
                    Real-time mobile &amp; browser alerts via WebSocket
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={pushAlerts}
                  onChange={(e) => setPushAlerts(e.target.checked)}
                  className="w-4 h-4 accent-accent rounded cursor-pointer"
                />
              </label>
            </div>

            <div className="pt-1 flex items-center justify-between">
              {savedNotice ? (
                <span className="text-xs text-[#15803D] font-semibold flex items-center gap-1">
                  <Check className="w-4 h-4" /> Preferences saved!
                </span>
              ) : (
                <span />
              )}
              <button
                onClick={handleSave}
                className="px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-semibold shadow-xs cursor-pointer"
              >
                Save Preferences
              </button>
            </div>
          </div>
        )}

        {/* Security & Access Section */}
        <div className={`${!isSuperAdmin ? 'pt-4 border-t border-line' : ''} space-y-4`}>
          <h2 className="text-sm font-bold text-ink flex items-center gap-2">
            <Shield className="w-4 h-4 text-accent" />
            Authentication &amp; Access Controls
          </h2>
          <div className="p-4 rounded-2xl bg-surface-subtle border border-line text-xs text-muted space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-ink">Primary Identifier:</span>
              <span className="font-mono break-all">{currentUser?.email}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-ink">Mobile Phone:</span>
              <span className="font-mono">{currentUser?.phone || 'Not set'}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-ink">Role Authorization:</span>
              <span className="font-semibold text-accent">{currentUser?.role}</span>
            </div>
          </div>
        </div>

        {/* Change Password with 6-Digit Email OTP */}
        <div className="pt-4 border-t border-line space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-ink flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-accent" />
                Change Password
              </h2>
              <p className="text-xs text-muted mt-0.5">
                Verify your email with a 6-digit OTP before setting a new password.
              </p>
            </div>
            <button
              type="button"
              disabled={sendingOtp || resendCooldown > 0}
              onClick={handleSendOtp}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-accent-soft text-accent hover:bg-accent-soft/80 border border-line disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
            >
              {sendingOtp ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Mail className="w-3.5 h-3.5" />
              )}
              <span>
                {resendCooldown > 0
                  ? `Resend OTP (${resendCooldown}s)`
                  : otpSent
                  ? 'Resend 6-Digit OTP'
                  : 'Send 6-Digit OTP to Email'}
              </span>
            </button>
          </div>

          {pwFeedback && (
            <div
              className={`p-3 rounded-xl text-xs font-medium border flex items-start gap-2 ${
                pwFeedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-red-50 text-red-700 border-red-200'
              }`}
            >
              {pwFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{pwFeedback.text}</span>
            </div>
          )}

          {otpSent && (
            <form
              onSubmit={handleChangePassword}
              className="p-4 rounded-2xl bg-surface-subtle border border-line space-y-4"
            >
              <div>
                <label
                  htmlFor="settings-otp-code"
                  className="block text-xs font-semibold text-ink mb-1"
                >
                  6-Digit Email Verification OTP <span className="text-red-600">*</span>
                </label>
                <input
                  id="settings-otp-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit code"
                  className="w-full sm:w-56 px-3.5 py-2 rounded-xl bg-white border border-line text-sm font-mono tracking-widest text-ink focus:outline-hidden focus:border-accent"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="settings-new-password"
                    className="block text-xs font-semibold text-ink mb-1"
                  >
                    New Password <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="settings-new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter strong password"
                      className="w-full pl-3.5 pr-9 py-2 rounded-xl bg-white border border-line text-sm text-ink focus:outline-hidden focus:border-accent"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                      aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    >
                      {showNewPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="settings-confirm-password"
                    className="block text-xs font-semibold text-ink mb-1"
                  >
                    Confirm New Password <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="settings-confirm-password"
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-line text-sm text-ink focus:outline-hidden focus:border-accent"
                  />
                </div>
              </div>

              {newPassword.length > 0 && (
                <div className="p-3 rounded-xl bg-white border border-line space-y-1.5">
                  <div className="text-[11px] font-semibold text-ink">
                    Strength: <span className="text-accent">{passwordState.strengthLabel}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {passwordState.rules.map((r) => (
                      <div
                        key={r.id}
                        className={`text-[11px] flex items-center gap-1.5 ${
                          r.satisfied ? 'text-emerald-700' : 'text-muted'
                        }`}
                      >
                        <Check className="w-3 h-3 shrink-0" />
                        <span>{r.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={updatingPassword}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {updatingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {updatingPassword ? 'Updating...' : 'Verify OTP & Update Password'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
