import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.tsx';
import {
  Settings,
  Bell,
  Shield,
  Smartphone,
  Globe,
  ArrowLeft,
  Check,
} from 'lucide-react';

export const SettingsView: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [pushAlerts, setPushAlerts] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSave = () => {
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-line">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/dashboard')}
            className="p-2 rounded-xl bg-white border border-line-strong text-muted hover:text-ink transition-colors cursor-pointer"
            title="Back to Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display text-2xl font-bold text-ink">User Settings</h1>
            <p className="text-xs text-muted">Manage preferences, notifications, and security</p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-line shadow-xs p-6 sm:p-8 space-y-6">
        {/* Notifications Section */}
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
                  Receive email alerts for project risks, blockers, and CEO approvals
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
        </div>

        {/* Security & Access Section */}
        <div className="pt-4 border-t border-line space-y-4">
          <h2 className="text-sm font-bold text-ink flex items-center gap-2">
            <Shield className="w-4 h-4 text-accent" />
            Authentication &amp; Access Controls
          </h2>
          <div className="p-4 rounded-2xl bg-surface-subtle border border-line text-xs text-muted space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ink">Primary Identifier:</span>
              <span className="font-mono">{currentUser?.email}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ink">Mobile Phone:</span>
              <span className="font-mono">{currentUser?.phone || 'Not set'}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ink">Role Authorization:</span>
              <span className="font-semibold text-accent">{currentUser?.role}</span>
            </div>
          </div>
        </div>

        <div className="pt-2 flex items-center justify-between">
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
    </div>
  );
};
