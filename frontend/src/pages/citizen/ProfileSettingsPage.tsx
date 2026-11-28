import React, { useState } from 'react';
import { User, Phone, Mail, ShieldCheck, BellRing, Save } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import grievanceLifecycleService from '../../services/grievanceLifecycleService';

export const ProfileSettingsPage: React.FC = () => {
  const { user, refreshUser } = useAuth() as any;
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await grievanceLifecycleService.updateProfile({ name: name.trim(), phone: phone.trim() });
      if (typeof refreshUser === 'function') {
        await refreshUser();
      }
      setMessage({ type: 'success', text: 'Profile and notification contact details updated.' });
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err?.response?.data?.detail || 'Failed to update profile details.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="gis-card p-6 sm:p-7">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F0FE] text-[#0047BA] text-[11px] font-bold uppercase tracking-wider mb-2">
          <User className="w-3.5 h-3.5" /> Citizen Account
        </div>
        <h1 className="text-2xl font-black text-[#1A202C] tracking-tight">Profile & Settings</h1>
        <p className="text-xs text-[#64748B] mt-1">
          Manage your contact phone and display details used for grievance updates, SMS alerts, and official follow-ups.
        </p>
      </div>

      {message && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {message.text}
        </div>
      )}

      <form onSubmit={handleSave} className="gis-card p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#1A202C] flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[#0047BA]" /> Full Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#0047BA]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#1A202C] flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-[#0047BA]" /> Mobile Number (SMS Alerts)
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98XXXXXXXX"
              className="w-full rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#0047BA]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#1A202C] flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#0047BA]" /> Registered Email
            </label>
            <input
              type="email"
              disabled
              value={user?.email || ''}
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#64748B]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#1A202C] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0047BA]" /> Portal Role
            </label>
            <input
              type="text"
              disabled
              value={user?.role || 'CITIZEN'}
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#64748B]"
            />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#EAEEF4] flex items-start gap-3">
          <BellRing className="w-4 h-4 text-[#0047BA] mt-0.5 shrink-0" />
          <div className="text-xs text-[#475569] space-y-1">
            <p className="font-bold text-[#1A202C]">Multi-Channel Notification Delivery</p>
            <p>
              In-App alerts are enabled for all 15 grievance lifecycle events. Email (SMTP) and SMS (Twilio/MSG91) are dispatched automatically when configured on the deployment environment.
            </p>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="btn-gis-primary text-xs !py-2.5 !px-5"
          >
            <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default ProfileSettingsPage;
