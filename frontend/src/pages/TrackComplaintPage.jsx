import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bot,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  MessageSquare,
  Paperclip,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
} from 'lucide-react';

const API_ORIGIN =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/api\/?$/, '') ||
  (import.meta.env.PROD ? '' : 'http://localhost:8000');

const LIFECYCLE_MILESTONES = [
  { key: 'SUBMITTED', label: 'Submitted' },
  { key: 'ACKNOWLEDGED', label: 'Received' },
  { key: 'UNDER_REVIEW', label: 'Under Review' },
  { key: 'ASSIGNED', label: 'Assigned' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'AWAITING_CITIZEN_RESPONSE', label: 'Awaiting Citizen' },
  { key: 'RESOLVED', label: 'Resolution Submitted' },
  { key: 'CLOSED', label: 'Closed' },
];

const TrackComplaintPage = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialId = searchParams.get('id') || searchParams.get('q') || '';

  const [searchQuery, setSearchQuery] = useState(initialId);
  const [validationErr, setValidationErr] = useState('');
  const [trackingData, setTrackingData] = useState(null);
  const [recentComplaints, setRecentComplaints] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSearch = useCallback(
    async (idToSearch) => {
      const q = (idToSearch !== undefined ? idToSearch : searchQuery || '').trim();
      if (!q || q.length < 1) {
        setValidationErr('Please enter a Complaint ID or tracking number (e.g., GRV-2026-100245).');
        return;
      }
      setValidationErr('');
      setLoading(true);
      setError('');
      setTrackingData(null);

      try {
        const res = await api.get(`/complaints/${encodeURIComponent(q)}/tracking`);
        setTrackingData(res.data);
        setSearchParams({ id: res.data?.complaint?.complaint_number || q });
      } catch (err) {
        if (err?.response?.status === 401) {
          setError('Please sign in to inspect authenticated grievance tracking records.');
        } else {
          setError(err?.response?.data?.detail || `Complaint record '${q}' was not found or access is restricted.`);
        }
      } finally {
        setLoading(false);
      }
    },
    [searchQuery, setSearchParams]
  );

  useEffect(() => {
    if (!user) return;
    api
      .get('/complaints')
      .then((res) => {
        if (Array.isArray(res.data)) {
          setRecentComplaints(res.data);
          if (!initialId && res.data.length > 0) {
            const firstId = res.data[0].complaint_number;
            setSearchQuery(firstId);
            handleSearch(firstId);
          }
        }
      })
      .catch(() => setRecentComplaints([]));
  }, [user]);

  useEffect(() => {
    if (initialId) {
      setSearchQuery(initialId);
      handleSearch(initialId);
    }
  }, [initialId]);

  const complaint = trackingData?.complaint || null;
  const timeline = trackingData?.timeline || [];
  const remarks = trackingData?.remarks || [];
  const clarifications = trackingData?.clarifications || [];
  const resolutionReport = trackingData?.resolution_report || null;
  const appeals = trackingData?.appeals || [];
  const docs = trackingData?.supporting_documents || [];

  const reachedStages = new Set(timeline.map((t) => String(t.stage || '').toUpperCase()));
  if (complaint?.status) reachedStages.add(String(complaint.status).toUpperCase());

  return (
    <div className="min-h-screen py-4 sm:py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Search Hero Card */}
        <div className="gis-card p-6 sm:p-8 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10.5px] uppercase font-extrabold tracking-widest text-[#4338CA] dark:text-[#22B8CF] bg-indigo-50 dark:bg-cyan-500/15 px-2.5 py-0.5 rounded-full border border-indigo-200 dark:border-cyan-500/30">
                  Authoritative Lifecycle Tracker
                </span>
                {complaint?.village_name && (
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                    {complaint.village_name}
                  </span>
                )}
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white mt-2 flex items-center gap-2.5">
                <Search className="w-6 h-6 text-[#22B8CF]" /> Track Specific Grievance
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                Inspect live status milestones, official remarks, clarification replies, supporting documents, appeals, and SLA timelines for a single complaint.
              </p>
            </div>

            {user && user.role !== 'CITIZEN' && (
              <Link
                to="/admin/complaints"
                className="text-xs font-bold text-[#4338CA] dark:text-[#22B8CF] inline-flex items-center gap-1 hover:underline shrink-0"
              >
                <span>Back to Complaint Queue</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSearch();
            }}
            className="flex flex-col sm:flex-row gap-2.5 pt-1"
          >
            <div className="relative flex-1">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (validationErr) setValidationErr('');
                }}
                placeholder="Enter Complaint ID (e.g., GRV-2026-100245)"
                aria-label="Complaint Tracking ID"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 font-mono text-xs sm:text-sm bg-slate-50 dark:bg-[#1E244D] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#22B8CF]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#4338CA] to-[#6C5CE7] hover:brightness-110 text-white font-bold text-xs sm:text-sm transition shadow-sm shrink-0 disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Retrieving...' : 'Track Complaint'}
            </button>
          </form>

          {validationErr && (
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" /> {validationErr}
            </p>
          )}

          {recentComplaints.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Quick Inspect:</span>
              {recentComplaints.slice(0, 6).map((item) => (
                <button
                  key={item.complaint_number}
                  type="button"
                  onClick={() => {
                    setSearchQuery(item.complaint_number);
                    handleSearch(item.complaint_number);
                  }}
                  className={`px-2.5 py-1 rounded-lg border font-mono text-[11px] font-bold transition cursor-pointer ${
                    complaint?.complaint_number === item.complaint_number
                      ? 'bg-indigo-50 dark:bg-cyan-500/20 border-[#4338CA] dark:border-[#22B8CF] text-[#4338CA] dark:text-[#22B8CF]'
                      : 'bg-slate-50 dark:bg-[#1E244D] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {item.complaint_number}
                </button>
              ))}
            </div>
          )}
        </div>

        {!complaint && !error && !loading && (
          <div className="gis-card p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Enter a Complaint ID above to inspect its full stage-by-stage redressal timeline and evidence records.
          </div>
        )}

        {error && (
          <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="font-semibold">{error}</span>
          </div>
        )}

        {complaint && (
          <div className="space-y-6">
            {/* Overdue / Delay Banner */}
            {(complaint.is_overdue || complaint.delay_explanation) && (
              <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/35 text-xs space-y-1">
                <div className="font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  {complaint.is_overdue ? 'SLA Deadline Exceeded — Delay Notice' : 'Updated SLA / Interim Delay Explanation'}
                </div>
                <p className="text-amber-800 dark:text-amber-100">
                  {complaint.delay_explanation || 'Awaiting updated resolution timeline from assigned department.'}
                </p>
              </div>
            )}

            {/* B. Complaint Summary Card */}
            <div className="gis-card p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xl font-mono font-black text-[#4338CA] dark:text-[#22B8CF]">
                      {complaint.complaint_number}
                    </span>
                    <StatusBadge status={complaint.status} />
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                      {complaint.category}
                    </span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">{complaint.title}</h2>
                </div>

                <div className="flex flex-col sm:items-end gap-1 text-xs shrink-0">
                  <span className="text-slate-500 dark:text-slate-400">
                    Priority: <strong className="text-slate-900 dark:text-white">{complaint.priority}</strong>
                  </span>
                  {complaint.expected_resolution_date && (
                    <span className={`font-bold px-2.5 py-0.5 rounded-md border ${
                      complaint.is_overdue
                        ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200'
                        : 'bg-cyan-50 dark:bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border-cyan-200'
                    }`}>
                      Expected Resolution: {new Date(complaint.expected_resolution_date).toLocaleDateString()}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200/80 dark:border-slate-700/70 space-y-1">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-[#22B8CF]" /> Department
                  </div>
                  <div className="font-bold">{complaint.department_name || 'Unassigned'}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200/80 dark:border-slate-700/70 space-y-1">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <UserCheck className="w-3.5 h-3.5 text-[#6C5CE7]" /> Assigned Officer
                  </div>
                  <div className="font-bold">{complaint.assigned_officer_name || 'Pending Assignment'}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200/80 dark:border-slate-700/70 space-y-1">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#12B886]" /> Location
                  </div>
                  <div className="font-bold truncate">{complaint.location || complaint.village_name}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200/80 dark:border-slate-700/70 space-y-1">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <User className="w-3.5 h-3.5 text-[#4338CA]" /> Complainant
                  </div>
                  <div className="font-bold truncate">{complaint.citizen_name}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200/80 dark:border-slate-700/70 space-y-1">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-amber-500" /> Submitted On
                  </div>
                  <div className="font-bold">
                    {complaint.created_at ? new Date(complaint.created_at).toLocaleDateString() : '—'}
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#1E244D]/50 border border-slate-200/80 dark:border-slate-700/70 text-xs space-y-1">
                <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Complaint Statement
                </span>
                <p className="text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                  {complaint.description}
                </p>
              </div>

              {/* 8-Stage Visual Workflow Stepper */}
              <div className="space-y-2.5 pt-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Lifecycle Stages Progress
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                  {LIFECYCLE_MILESTONES.map((step, idx) => {
                    const isCurrent = complaint.status === step.key;
                    const done = reachedStages.has(step.key) || (step.key === 'ACKNOWLEDGED' && timeline.length > 0);
                    return (
                      <div
                        key={step.key}
                        className={`p-2.5 rounded-xl border text-center text-[11px] font-bold transition ${
                          isCurrent
                            ? 'bg-gradient-to-br from-[#4338CA] to-[#6C5CE7] text-white border-[#4338CA] shadow-sm'
                            : done
                              ? 'bg-teal-50 dark:bg-teal-500/15 text-teal-800 dark:text-teal-300 border-teal-200 dark:border-teal-500/30'
                              : 'bg-slate-50 dark:bg-[#1E244D]/40 text-slate-400 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="text-[9.5px] opacity-80">Step {idx + 1}</div>
                        <div className="truncate mt-0.5">{step.label}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* C & D: Vertical DB-Generated Tracking Timeline + Additional Records */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 gis-card p-6 sm:p-7 space-y-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-black flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#22B8CF]" />
                    Verified Chronological Tracking Timeline ({timeline.length})
                  </h3>
                  <Link
                    to={user?.role === 'CITIZEN' ? `/citizen/complaints/${complaint.id}` : `/admin/complaints/${complaint.id}`}
                    className="text-xs font-bold text-[#4338CA] dark:text-[#22B8CF] hover:underline"
                  >
                    Open Workspace →
                  </Link>
                </div>

                {timeline.length === 0 ? (
                  <p className="text-xs text-slate-500">No status history recorded yet.</p>
                ) : (
                  <div className="relative pl-4 space-y-6 before:content-[''] before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
                    {timeline.map((ev) => (
                      <div key={ev.id} className="relative pl-5 space-y-1 text-xs">
                        <span
                          className={`absolute left-[-7px] top-1 w-3.5 h-3.5 rounded-full ring-4 ring-white dark:ring-[#171B3A] ${
                            ev.kind === 'RESOLUTION'
                              ? 'bg-[#12B886]'
                              : ev.kind === 'APPEAL'
                                ? 'bg-[#6C5CE7]'
                                : ev.kind === 'INTERIM_UPDATE'
                                  ? 'bg-amber-500'
                                  : 'bg-[#22B8CF]'
                          }`}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">{ev.title}</span>
                          <span className="text-[10.5px] text-slate-400">
                            {ev.timestamp ? new Date(ev.timestamp).toLocaleString() : '—'}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{ev.remarks}</p>
                        <div className="text-[10.5px] text-slate-400 font-medium">Actor: {ev.actor}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Right Column: Public Remarks, Clarifications, Resolution ATR, Appeals, Docs */}
              <div className="lg:col-span-5 space-y-5">
                {/* Department Remarks */}
                <div className="gis-card p-5 space-y-3">
                  <h3 className="text-sm font-black flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#4338CA]" /> Official Department Remarks ({remarks.length})
                  </h3>
                  {remarks.length === 0 ? (
                    <p className="text-xs text-slate-500">No official remarks posted yet.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {remarks.map((r) => (
                        <div key={r.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200 dark:border-slate-700 space-y-1">
                          <div className="flex justify-between font-bold">
                            <span>{r.author_name} ({r.author_role})</span>
                            <span className="text-[10px] text-slate-400">{new Date(r.created_at).toLocaleDateString()}</span>
                          </div>
                          <p className="text-slate-700 dark:text-slate-200">{r.content}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Clarifications */}
                {clarifications.length > 0 && (
                  <div className="gis-card p-5 space-y-3">
                    <h3 className="text-sm font-black">Clarification Exchanges ({clarifications.length})</h3>
                    {clarifications.map((cl) => (
                      <div key={cl.id} className="p-3 rounded-xl bg-purple-50/70 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-500/30 text-xs space-y-1.5">
                        <p className="font-semibold">Request: {cl.message}</p>
                        {(cl.responses || []).map((cr) => (
                          <div key={cr.id} className="p-2 rounded-lg bg-white dark:bg-[#171B3A] text-slate-700 dark:text-slate-200">
                            Citizen Reply: {cr.response_text}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}

                {/* Resolution Report (ATR) */}
                {resolutionReport && (
                  <div className="gis-card p-5 space-y-2 border-l-4 border-l-[#12B886]">
                    <h3 className="text-sm font-black flex items-center gap-2 text-teal-700 dark:text-teal-300">
                      <CheckCircle2 className="w-4 h-4" /> Resolution Report (ATR)
                    </h3>
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      {resolutionReport.resolution_explanation}
                    </p>
                    <div className="text-[11px] text-slate-500">
                      Certified by: {resolutionReport.officer_name} ({resolutionReport.officer_designation})
                    </div>
                  </div>
                )}

                {/* Appeals History */}
                {appeals.length > 0 && (
                  <div className="gis-card p-5 space-y-2">
                    <h3 className="text-sm font-black flex items-center gap-2">
                      <Scale className="w-4 h-4 text-[#6C5CE7]" /> Appeal History ({appeals.length})
                    </h3>
                    {appeals.map((ap) => (
                      <div key={ap.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                        <div className="font-bold flex justify-between">
                          <span>{ap.appeal_number}</span>
                          <span>{ap.status}</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">{ap.reason}</p>
                        {ap.decision_reason && <p className="font-semibold text-teal-700 dark:text-teal-300">Decision: {ap.decision_reason}</p>}
                      </div>
                    ))}
                  </div>
                )}

                {/* Supporting Documents */}
                {docs.length > 0 && (
                  <div className="gis-card p-5 space-y-2.5">
                    <h3 className="text-sm font-black flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#22B8CF]" /> Supporting Documents ({docs.length})
                    </h3>
                    {docs.map((doc, idx) => (
                      <a
                        key={idx}
                        href={doc.file_path?.startsWith('http') ? doc.file_path : `${API_ORIGIN}${doc.file_path}`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200 dark:border-slate-700 text-xs hover:border-[#22B8CF] transition"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Paperclip className="w-3.5 h-3.5 text-[#22B8CF] shrink-0" />
                          <div className="min-w-0">
                            <div className="font-bold truncate">{doc.title}</div>
                            <div className="text-[10.5px] text-slate-400">{doc.source}</div>
                          </div>
                        </div>
                        <span className="text-[11px] font-bold text-[#4338CA] dark:text-[#22B8CF]">Open</span>
                      </a>
                    ))}
                  </div>
                )}

                {/* AI Assistant CTA */}
                <div className="navy-command-surface p-5 rounded-2xl space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-cyan-300">
                    <Sparkles className="w-4 h-4" /> Evidence-Grounded AI Assistant
                  </div>
                  <p className="text-[11.5px] text-slate-300 leading-relaxed">
                    Query verified records and resolution status for <strong>{complaint.complaint_number}</strong> with NLI hallucination checks.
                  </p>
                  <Link
                    to={`/ai-assistant?q=${encodeURIComponent(`What is the current progress and expected resolution timeline for ${complaint.complaint_number}?`)}`}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition"
                  >
                    <Bot className="w-4 h-4" /> Ask AI About This Complaint
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default TrackComplaintPage;
