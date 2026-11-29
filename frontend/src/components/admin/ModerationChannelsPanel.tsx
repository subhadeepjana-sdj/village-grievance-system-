import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert, PlusCircle, CheckCircle2, Copy, XCircle, RefreshCw } from 'lucide-react';
import api from '../../api/client';

export const ModerationChannelsPanel: React.FC<{ onIntakeCreated?: () => void }> = ({
  onIntakeCreated,
}) => {
  const [flagged, setFlagged] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState('');

  // Multi-channel intake form
  const [channel, setChannel] = useState('WALK_IN_DESK');
  const [channelRef, setChannelRef] = useState('');
  const [lang, setLang] = useState('en');
  const [citizenName, setCitizenName] = useState('');
  const [citizenPhone, setCitizenPhone] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Water Supply');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadFlagged = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/moderation/flagged');
      setFlagged(Array.isArray(res.data) ? res.data : []);
    } catch {
      setFlagged([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFlagged();
  }, []);

  const handleResolve = async (
    id: number,
    action: 'APPROVE_VALID' | 'MARK_DUPLICATE' | 'MARK_SPAM_INVALID',
    rejectComplaint = false
  ) => {
    const moderator_note =
      (notes[id] || '').trim() ||
      (action === 'APPROVE_VALID'
        ? 'Verified valid civic complaint by staff.'
        : action === 'MARK_DUPLICATE'
          ? 'Linked duplicate of existing grievance.'
          : 'Marked invalid spam after human inspection.');
    await api.patch(`/admin/moderation/${id}/resolve`, {
      action,
      moderator_note,
      reject_complaint: rejectComplaint,
    });
    setMsg(`Moderation decision (${action}) recorded.`);
    loadFlagged();
    onIntakeCreated?.();
  };

  const handleChannelIntake = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMsg('');
    try {
      const res = await api.post('/channels/complaints', {
        submission_channel: channel,
        channel_reference_id: channelRef || undefined,
        source_language: lang,
        citizen_name: citizenName || undefined,
        citizen_phone: citizenPhone || undefined,
        title,
        category,
        location: location || undefined,
        description,
      });
      setTitle('');
      setDescription('');
      setChannelRef('');
      setMsg(`Logged ${res.data.complaint_number} via ${channel} preserving original complaint text.`);
      loadFlagged();
      onIntakeCreated?.();
    } catch (err: any) {
      setMsg(err?.response?.data?.detail || 'Channel intake failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex items-center justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg('')} className="font-bold cursor-pointer">
            ×
          </button>
        </div>
      )}

      {/* Multi-Channel Desk / Helpline / Kiosk Intake */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-4">
        <div>
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-[#0047BA]" /> Multi-Channel Grievance Intake
            (Walk-In Desk / Helpline / Kiosk)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Log offline or assisted complaints while preserving the citizen&apos;s exact original wording verbatim and auto-screening for duplicates.
          </p>
        </div>

        <form onSubmit={handleChannelIntake} className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2"
          >
            <option value="WALK_IN_DESK">Walk-In Desk</option>
            <option value="HELPLINE_ASSISTED">Helpline Assisted Call</option>
            <option value="KIOSK_API">Village CSC / Kiosk Terminal</option>
          </select>
          <input
            placeholder="Channel Reference ID (e.g. DESK-01)"
            value={channelRef}
            onChange={(e) => setChannelRef(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2"
          />
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2"
          >
            <option value="en">Source Language: English</option>
            <option value="hi">Source Language: हिन्दी (Preserved Verbatim)</option>
            <option value="or">Source Language: ଓଡ଼ିଆ (Preserved Verbatim)</option>
          </select>

          <input
            placeholder="Citizen Name"
            value={citizenName}
            onChange={(e) => setCitizenName(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2"
          />
          <input
            placeholder="Citizen Phone"
            value={citizenPhone}
            onChange={(e) => setCitizenPhone(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2"
          />
          <input
            placeholder="Category (e.g. Water Supply)"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2"
          />

          <input
            required
            placeholder="Original Grievance Subject / Title *"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 md:col-span-2"
          />
          <input
            placeholder="Ward / Location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2"
          />
          <textarea
            required
            rows={2}
            placeholder="Full Citizen Statement (original language preserved verbatim) *"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 md:col-span-2"
          />
          <button
            type="submit"
            disabled={submitting}
            className="btn-gis-primary text-xs !py-2.5 justify-center"
          >
            {submitting ? 'Logging Intake...' : 'Submit Channel Grievance'}
          </button>
        </form>
      </div>

      {/* Human Review Queue for Potential Duplicates & Spam */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600" /> Duplicate &amp; Spam Screening Review
              Queue ({flagged.length})
            </h2>
            <p className="text-xs text-slate-500">
              Flagged grievances are never auto-rejected. Staff verify validity, link duplicates, or dismiss invalid spam safely.
            </p>
          </div>
          <button
            type="button"
            onClick={loadFlagged}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Queue
          </button>
        </div>

        {flagged.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            No flagged spam or duplicate grievances currently awaiting review.
          </p>
        ) : (
          <div className="space-y-3 text-xs">
            {flagged.map((c) => (
              <div
                key={c.id}
                className="p-4 rounded-xl border border-amber-200 bg-amber-50/30 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/admin/complaints/${c.complaint_number}`}
                      className="font-mono font-bold text-[#0047BA] hover:underline"
                    >
                      {c.complaint_number}
                    </Link>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                      {c.submission_channel || 'WEB_PORTAL'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px]">
                      {c.review_status}
                    </span>
                    {c.is_flagged_spam && (
                      <span className="px-2 py-0.5 rounded bg-red-100 text-red-800 font-bold text-[10px]">
                        Spam Score: {Math.round((c.spam_score || 0) * 100)}%
                      </span>
                    )}
                    {c.duplicate_score && (
                      <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[10px]">
                        Duplicate Match: {Math.round(c.duplicate_score * 100)}% (#{c.potential_duplicate_of_id})
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500">Status: {c.status}</span>
                </div>

                <p className="font-bold text-slate-900">{c.title}</p>
                {c.spam_reason && <p className="text-red-700 font-semibold">Reason: {c.spam_reason}</p>}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Moderator explanation note..."
                    value={notes[c.id] || ''}
                    onChange={(e) => setNotes((p) => ({ ...p, [c.id]: e.target.value }))}
                    className="flex-1 min-w-[200px] rounded-lg border border-slate-200 px-2.5 py-1.5 bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleResolve(c.id, 'APPROVE_VALID', false)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve Valid
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResolve(c.id, 'MARK_DUPLICATE', false)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0047BA] text-white font-bold cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> Mark Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResolve(c.id, 'MARK_SPAM_INVALID', true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 text-white font-bold cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Reject Invalid
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ModerationChannelsPanel;
