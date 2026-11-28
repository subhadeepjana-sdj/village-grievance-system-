import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Scale,
  FileText,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Upload,
  Send,
  Paperclip,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import grievanceLifecycleService, { AppealItem } from '../../services/grievanceLifecycleService';

const STATUS_BADGES: Record<string, string> = {
  SUBMITTED: 'bg-blue-50 text-blue-700 border-blue-200',
  UNDER_REVIEW: 'bg-amber-50 text-amber-800 border-amber-200',
  AWAITING_CITIZEN_RESPONSE: 'bg-purple-50 text-purple-800 border-purple-200',
  APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  REJECTED: 'bg-red-50 text-red-700 border-red-200',
};

const API_ORIGIN =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/api\/?$/, '') ||
  (import.meta.env.PROD ? '' : 'http://localhost:8000');

export const MyAppealsPage: React.FC = () => {
  const [appeals, setAppeals] = useState<AppealItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [responseTextById, setResponseTextById] = useState<Record<number, string>>({});
  const [responseFileById, setResponseFileById] = useState<Record<number, File | null>>({});
  const [submittingId, setSubmittingId] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadAppeals = async () => {
    setLoading(true);
    try {
      const data = await grievanceLifecycleService.getMyAppeals();
      setAppeals(data);
      if (data.length > 0 && expandedId === null) {
        setExpandedId(data[0].id);
      }
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.detail || 'Failed to load your appeals.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAppeals();
  }, []);

  const handleRespond = async (appealId: number) => {
    const text = (responseTextById[appealId] || '').trim();
    if (text.length < 3) {
      setBanner({ type: 'error', text: 'Please enter a response before submitting.' });
      return;
    }
    setSubmittingId(appealId);
    setBanner(null);
    try {
      await grievanceLifecycleService.respondToAppealInfoRequest(
        appealId,
        text,
        responseFileById[appealId] || null
      );
      setBanner({ type: 'success', text: 'Additional appeal information submitted successfully.' });
      setResponseTextById((prev) => ({ ...prev, [appealId]: '' }));
      setResponseFileById((prev) => ({ ...prev, [appealId]: null }));
      await loadAppeals();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.detail || 'Failed to submit appeal response.',
      });
    } finally {
      setSubmittingId(null);
    }
  };

  const filtered = appeals.filter((a) =>
    statusFilter === 'ALL' ? true : a.status === statusFilter
  );

  return (
    <div className="space-y-6">
      <div className="gis-card p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F0FE] text-[#0047BA] text-[11px] font-bold uppercase tracking-wider mb-2">
            <Scale className="w-3.5 h-3.5" /> Citizen Appeals Portal
          </div>
          <h1 className="text-2xl font-black text-[#1A202C] tracking-tight">My Appeals</h1>
          <p className="text-xs text-[#64748B] mt-1">
            Track post-resolution appeals, appellate officer review progress, and respond to additional information requests.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAppeals}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#E2E8F0] text-xs font-bold text-[#1A202C] hover:bg-[#F8FAFC] transition cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {banner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="font-bold ml-4 cursor-pointer">
            ×
          </button>
        </div>
      )}

      {/* Status tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'ALL', label: `All (${appeals.length})` },
          { key: 'SUBMITTED', label: 'Submitted' },
          { key: 'UNDER_REVIEW', label: 'Under Review' },
          { key: 'AWAITING_CITIZEN_RESPONSE', label: 'Awaiting Your Response' },
          { key: 'APPROVED', label: 'Approved' },
          { key: 'REJECTED', label: 'Rejected' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setStatusFilter(tab.key)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              statusFilter === tab.key
                ? 'bg-[#0047BA] text-white shadow-xs'
                : 'bg-white border border-[#EAEEF4] text-[#64748B] hover:text-[#1A202C]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="gis-card p-10 text-center text-xs text-[#64748B]">
          Loading your appeals...
        </div>
      ) : filtered.length === 0 ? (
        <div className="gis-card p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-[#E8F0FE] text-[#0047BA] flex items-center justify-center mx-auto">
            <Scale className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-black text-[#1A202C]">No Appeals Found</h3>
          <p className="text-xs text-[#64748B] max-w-md mx-auto">
            If you are dissatisfied with a resolved or closed grievance resolution report, open that grievance and file an appeal.
          </p>
          <Link to="/dashboard" className="btn-gis-primary text-xs !py-2 !px-4 inline-flex">
            Go to My Complaints
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((appeal) => {
            const isOpen = expandedId === appeal.id;
            const badgeCls = STATUS_BADGES[appeal.status] || 'bg-slate-100 text-slate-700 border-slate-200';
            return (
              <div key={appeal.id} className="gis-card overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : appeal.id)}
                  className="w-full p-5 sm:p-6 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#F8FAFC] transition cursor-pointer"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-black px-2.5 py-0.5 rounded bg-[#E8F0FE] text-[#0047BA]">
                        {appeal.appeal_number}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-[#64748B] bg-[#F1F5F9] px-2 py-0.5 rounded">
                        Ref: {appeal.complaint_number || `#${appeal.complaint_id}`}
                      </span>
                      <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${badgeCls}`}>
                        {appeal.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#1A202C]">
                      {appeal.complaint_title || 'Grievance Appeal'}
                    </h3>
                    <p className="text-xs text-[#64748B] line-clamp-2">{appeal.reason}</p>
                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#94A3B8]">
                      <span>Filed: {new Date(appeal.created_at).toLocaleString()}</span>
                      {appeal.assigned_officer_name && (
                        <span>Appellate Officer: {appeal.assigned_officer_name}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0047BA] shrink-0">
                    <span>{isOpen ? 'Hide Details' : 'Inspect Timeline'}</span>
                    {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-[#EAEEF4] bg-[#F8FAFC]/60 p-5 sm:p-6 space-y-5">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                      <div className="bg-white rounded-xl border border-[#EAEEF4] p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-black uppercase tracking-wider text-[#64748B]">
                            Appeal Submission & Decision
                          </h4>
                          <Link
                            to={`/citizen/complaints/${appeal.complaint_id}`}
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#0047BA] hover:underline"
                          >
                            Open Original Grievance <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                        <p className="text-xs text-[#1A202C] whitespace-pre-wrap">{appeal.reason}</p>

                        {appeal.supporting_doc_path && (
                          <a
                            href={`${API_ORIGIN}${appeal.supporting_doc_path}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0047BA] hover:underline"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            {appeal.supporting_doc_name || 'View Supporting Document'}
                          </a>
                        )}

                        {appeal.decision_reason && (
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                            <p className="text-[11px] font-bold uppercase text-[#64748B]">
                              Appellate Decision / Remarks
                            </p>
                            <p className="text-xs text-[#1A202C] font-medium">{appeal.decision_reason}</p>
                            {appeal.decided_at && (
                              <p className="text-[11px] text-[#94A3B8]">
                                Updated {new Date(appeal.decided_at).toLocaleString()}
                              </p>
                            )}
                          </div>
                        )}

                        {appeal.resolution_report && (
                          <div className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-1">
                            <p className="text-[11px] font-bold uppercase text-emerald-800">
                              Preserved Original Resolution Report ({appeal.resolution_report.officer_name})
                            </p>
                            <p className="text-xs text-slate-700">
                              {appeal.resolution_report.action_taken_report}
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="bg-white rounded-xl border border-[#EAEEF4] p-4 space-y-3">
                        <h4 className="text-xs font-black uppercase tracking-wider text-[#64748B]">
                          Appeal Status History
                        </h4>
                        <div className="space-y-3">
                          {appeal.history.map((h) => (
                            <div key={h.id} className="flex items-start gap-2.5 text-xs">
                              <div className="w-2 h-2 rounded-full bg-[#0047BA] mt-1.5 shrink-0" />
                              <div className="space-y-0.5">
                                <div className="font-bold text-[#1A202C]">
                                  {h.new_status.replace(/_/g, ' ')}{' '}
                                  <span className="font-normal text-[#64748B]">by {h.changed_by_name}</span>
                                </div>
                                {h.remarks && <p className="text-[#475569]">{h.remarks}</p>}
                                <div className="text-[11px] text-[#94A3B8]">
                                  {new Date(h.created_at).toLocaleString()}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {appeal.status === 'AWAITING_CITIZEN_RESPONSE' && (
                      <div className="bg-purple-50 border border-purple-200 rounded-xl p-4 space-y-3">
                        <div className="flex items-center gap-2 text-purple-900 font-bold text-xs">
                          <AlertCircle className="w-4 h-4" />
                          Appellate Officer Requested Additional Information
                        </div>
                        {appeal.additional_info_request && (
                          <p className="text-xs text-purple-950 bg-white/80 rounded-lg p-3 border border-purple-100">
                            {appeal.additional_info_request}
                          </p>
                        )}
                        <textarea
                          rows={3}
                          value={responseTextById[appeal.id] || ''}
                          onChange={(e) =>
                            setResponseTextById((prev) => ({ ...prev, [appeal.id]: e.target.value }))
                          }
                          placeholder="Provide clarification or additional justification for your appeal..."
                          className="w-full rounded-xl border border-purple-200 bg-white px-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#0047BA]"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <label className="inline-flex items-center gap-2 text-xs font-semibold text-purple-900 cursor-pointer">
                            <Upload className="w-4 h-4" />
                            <span>
                              {responseFileById[appeal.id]?.name || 'Attach supporting document (optional)'}
                            </span>
                            <input
                              type="file"
                              accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
                              className="hidden"
                              onChange={(e) =>
                                setResponseFileById((prev) => ({
                                  ...prev,
                                  [appeal.id]: e.target.files?.[0] || null,
                                }))
                              }
                            />
                          </label>
                          <button
                            type="button"
                            disabled={submittingId === appeal.id}
                            onClick={() => handleRespond(appeal.id)}
                            className="btn-gis-primary text-xs !py-2 !px-4"
                          >
                            <Send className="w-3.5 h-3.5" />
                            {submittingId === appeal.id ? 'Submitting...' : 'Submit Appeal Response'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default MyAppealsPage;
