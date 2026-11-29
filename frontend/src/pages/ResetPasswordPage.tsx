import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Lock, CheckCircle2, AlertCircle, ArrowLeft } from 'lucide-react';
import publicPortalService from '../services/publicPortalService';

export const ResetPasswordPage: React.FC = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const initialToken = searchParams.get('token') || '';

  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await publicPortalService.resetPassword(token.trim(), newPassword);
      setSuccessMsg(res.message);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Password reset failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-12 px-4">
      <div className="gis-card p-6 sm:p-8 space-y-5">
        <div className="space-y-1.5">
          <div className="w-10 h-10 rounded-xl bg-[#E8F0FE] text-[#0047BA] flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-black text-[#1A202C]">{t('auth.resetTitle')}</h1>
          <p className="text-xs text-[#64748B]">{t('auth.resetSubtitle')}</p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-2">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
              <span>{successMsg}</span>
            </div>
            <Link to="/login" className="btn-gis-primary text-xs !py-1.5 !px-3 inline-flex">
              Sign In Now
            </Link>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {!initialToken && (
            <div>
              <label className="text-xs font-bold text-[#1A202C] block mb-1">Reset Token</label>
              <input
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste reset token..."
                className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs font-mono"
              />
            </div>
          )}
          <div>
            <label className="text-xs font-bold text-[#1A202C] block mb-1">New Password (min 8 chars)</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-[#1A202C] block mb-1">Confirm New Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
            />
          </div>
          <button type="submit" disabled={busy} className="btn-gis-primary w-full justify-center text-xs !py-2.5">
            {busy ? 'Updating...' : t('auth.updatePassword')}
          </button>
        </form>

        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0047BA] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> {t('auth.backToLogin')}
        </Link>
      </div>
    </div>
  );
};

export default ResetPasswordPage;
