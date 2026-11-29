import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { KeyRound, ArrowLeft, CheckCircle2, AlertCircle, Send } from 'lucide-react';
import publicPortalService from '../services/publicPortalService';

export const ForgotPasswordPage: React.FC = () => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ message: string; email_dispatched: boolean } | null>(null);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const data = await publicPortalService.forgotPassword(email.trim());
      setResult(data);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Could not process password reset request.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-12 px-4">
      <div className="gis-card p-6 sm:p-8 space-y-5">
        <div className="space-y-1.5">
          <div className="w-10 h-10 rounded-xl bg-[#E8F0FE] text-[#0047BA] flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-black text-[#1A202C]">{t('auth.forgotTitle')}</h1>
          <p className="text-xs text-[#64748B]">{t('auth.forgotSubtitle')}</p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1.5">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
              <span>{result.message}</span>
            </div>
            <p className="text-[11px] text-emerald-800">
              {result.email_dispatched
                ? 'SMTP confirmed dispatch to your mailbox. Check spam/inbox for the reset link (valid 30 minutes).'
                : 'Note: Outbound SMTP is currently unconfigured on this server; contact your Panchayat System Administrator if you cannot receive email links.'}
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-bold text-[#1A202C] block">Registered Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="citizen@village.gov.in"
              className="w-full rounded-xl border border-[#E2E8F0] px-3.5 py-2.5 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="btn-gis-primary w-full justify-center text-xs !py-2.5"
          >
            <Send className="w-3.5 h-3.5" />
            {busy ? 'Sending Request...' : t('auth.sendResetLink')}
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

export default ForgotPasswordPage;
