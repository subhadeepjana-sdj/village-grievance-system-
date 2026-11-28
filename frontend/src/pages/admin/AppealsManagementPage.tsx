import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Scale,
  Search,
  UserCheck,
  CheckCircle2,
  XCircle,
  MessageSquarePlus,
  ExternalLink,
  Paperclip,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import grievanceLifecycleService, { AppealItem } from '../../services/grievanceLifecycleService';
import governanceService, {
  AppealReviewItem,
  EligibleAppellateOfficer,
} from '../../services/governanceService';

const STATUS_TABS = [
  { key: 'ALL', label: 'All Appeals' },
  { key: 'SUBMITTED', label: 'Pending' },
  { key: 'UNDER_REVIEW', label: 'Under Review' },
  { key: 'AWAITING_CITIZEN_RESPONSE', label: 'Awaiting Citizen Response' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'REJECTED', label: 'Rejected' },
];

const API_ORIGIN =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/api\/?$/, '') ||
  (import.meta.env.PROD ? '' : 'http://localhost:8000');

export const AppealsManagementPage: React.FC = () => {
  const { user } = useAuth();
  const [appeals, setAppeals] = useState<AppealItem[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: number; name: string }>>([]);
  const [officers, setOfficers] = useState<EligibleAppellateOfficer[]>([]);
  const [appealReviews, setAppealReviews] = useState<AppealReviewItem[]>([]);

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [officerFilter, setOfficerFilter] = useState('');
  const [search, setSearch] = useState('');

  const [selected, setSelected] = useState<AppealItem | null>(null);
  const [assignOfficerId, setAssignOfficerId] = useState('');
  const [nextStatus, setNextStatus] = useState('UNDER_REVIEW');
  const [decisionReason, setDecisionReason] = useState('');
  const [additionalInfoReq, setAdditionalInfoReq] = useState('');

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [appealsRes, deptRes, officerRes] = await Promise.all([
        grievanceLifecycleService.getAdminAppeals({
          status_filter: statusFilter === 'ALL' ? undefined : statusFilter,
          department_id: departmentFilter ? Number(departmentFilter) : undefined,
          assigned_officer_id: officerFilter ? Number(officerFilter) : undefined,
          search: search.trim() || undefined,
        }),
        api.get('/departments'),
        governanceService.getEligibleAppellateOfficers(selected?.complaint_id).catch(() => []),
      ]);
      setAppeals(appealsRes);
      setDepartments(deptRes?.data || []);
      setOfficers(officerRes || []);
      if (selected) {
        const refreshed = appealsRes.find((a) => a.id === selected.id) || appealsRes[0] || null;
        setSelected(refreshed);
      } else if (appealsRes.length > 0) {
        setSelected(appealsRes[0]);
      }
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.detail || 'Failed to load appeals management workspace.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter, departmentFilter, officerFilter]);

  useEffect(() => {
    if (!selected) {
      setAppealReviews([]);
      return;
    }
    governanceService
      .getEligibleAppellateOfficers(selected.complaint_id)
      .then((res) => setOfficers(res || []))
      .catch(() => {});
    governanceService
      .listAppealReviews(selected.id)
      .then((res) => setAppealReviews(res || []))
      .catch(() => setAppealReviews([]));
  }, [selected?.id, selected?.complaint_id]);

  const handleAssign = async () => {
    if (!selected || !assignOfficerId) return;
    setBusy(true);
    try {
      await grievanceLifecycleService.assignAppealOfficer(selected.id, Number(assignOfficerId));
      setBanner({ type: 'success', text: `Appeal ${selected.appeal_number} assigned for appellate review.` });
      await loadData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.response?.data?.detail || 'Failed to assign appellate officer.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    try {
      await grievanceLifecycleService.updateAppealStatus(selected.id, {
        status: nextStatus,
        decision_reason: decisionReason,
        additional_info_request:
          nextStatus === 'AWAITING_CITIZEN_RESPONSE' ? additionalInfoReq || decisionReason : undefined,
      });
      setDecisionReason('');
      setAdditionalInfoReq('');
      setBanner({ type: 'success', text: `Appeal ${selected.appeal_number} updated to ${nextStatus.replace(/_/g, ' ')}.` });
      await loadData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.response?.data?.detail || 'Failed to update appeal status.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="gis-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F0FE] text-[#0047BA] text-[11px] font-bold uppercase tracking-wider mb-2">
            <Scale className="w-3.5 h-3.5" /> Appellate Oversight
          </div>
          <h1 className="text-2xl font-black text-[#1A202C] tracking-tight">Appeals Management</h1>
          <p className="text-xs text-[#64748B] mt-1">
            Review citizen appeals alongside preserved Action Taken Reports, assign appellate officers, and record reasoned decisions.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#E2E8F0] text-xs font-bold text-[#1A202C] hover:bg-[#F8FAFC] cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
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

      {/* Filters */}
      <div className="gis-card p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          {STATUS_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setStatusFilter(t.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                statusFilter === t.key
                  ? 'bg-[#0047BA] text-white'
                  : 'bg-[#F8FAFC] text-[#64748B] hover:text-[#1A202C]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="relative md:col-span-2">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadData()}
              placeholder="Search appeal number or reason..."
              className="w-full rounded-xl border border-[#E2E8F0] pl-9 pr-3 py-2 text-xs"
            />
          </div>

          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={officerFilter}
            onChange={(e) => setOfficerFilter(e.target.value)}
            className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
          >
            <option value="">All Appellate Officers</option>
            {officers.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} ({o.role})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left List */}
        <div className="lg:col-span-5 space-y-3">
          {loading ? (
            <div className="gis-card p-8 text-center text-xs text-[#64748B]">Loading appeals...</div>
          ) : appeals.length === 0 ? (
            <div className="gis-card p-8 text-center text-xs text-[#64748B]">No matching appeals found.</div>
          ) : (
            appeals.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setSelected(a)}
                className={`w-full text-left gis-card p-4 space-y-1.5 transition cursor-pointer ${
                  selected?.id === a.id ? 'ring-2 ring-[#0047BA]' : 'hover:bg-[#F8FAFC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-black text-[#0047BA]">{a.appeal_number}</span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                    {a.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="text-xs font-bold text-[#1A202C]">{a.complaint_title || a.complaint_number}</p>
                <p className="text-xs text-[#64748B] line-clamp-2">{a.reason}</p>
                <div className="text-[11px] text-[#94A3B8] flex items-center justify-between">
                  <span>Citizen: {a.citizen_name || 'Citizen'}</span>
                  <span>Officer: {a.assigned_officer_name || 'Unassigned'}</span>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Right Detail Panel */}
        <div className="lg:col-span-7">
          {!selected ? (
            <div className="gis-card p-10 text-center text-xs text-[#64748B]">
              Select an appeal from the list to inspect full details, preserved resolution reports, and appellate controls.
            </div>
          ) : (
            <div className="gis-card p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAEEF4] pb-4">
                <div>
                  <span className="font-mono text-xs font-black text-[#0047BA]">{selected.appeal_number}</span>
                  <h2 className="text-lg font-black text-[#1A202C]">{selected.complaint_title}</h2>
                  <p className="text-xs text-[#64748B]">
                    Complaint {selected.complaint_number} • Department: {selected.department_name || 'Unassigned'} • Citizen:{' '}
                    {selected.citizen_name}
                  </p>
                </div>
                <Link
                  to={`/admin/complaints/${selected.complaint_id}`}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#0047BA] hover:underline"
                >
                  Open Grievance <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="space-y-2 text-xs">
                <h3 className="font-black uppercase text-[11px] text-[#64748B]">Citizen Appeal Statement</h3>
                <p className="text-[#1A202C] bg-[#F8FAFC] p-3.5 rounded-xl border border-[#EAEEF4] whitespace-pre-wrap">
                  {selected.reason}
                </p>
                {selected.supporting_doc_path && (
                  <a
                    href={`${API_ORIGIN}${selected.supporting_doc_path}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 font-bold text-[#0047BA] hover:underline"
                  >
                    <Paperclip className="w-3.5 h-3.5" /> {selected.supporting_doc_name || 'Appeal Evidence'}
                  </a>
                )}
              </div>

              {selected.resolution_report && (
                <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-1.5 text-xs">
                  <p className="font-black uppercase text-[11px] text-emerald-800">
                    Preserved Original Resolution Report (ATR) — {selected.resolution_report.officer_name}
                  </p>
                  <p className="text-[#1A202C]">{selected.resolution_report.action_taken_report}</p>
                  <p className="text-[#475569]">{selected.resolution_report.resolution_explanation}</p>
                </div>
              )}

              {/* Assign Appellate Officer */}
              {['ADMIN', 'PANCHAYAT_STAFF'].includes(user?.role) && (
                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#EAEEF4] flex flex-wrap items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#0047BA]" />
                  <select
                    value={assignOfficerId}
                    onChange={(e) => setAssignOfficerId(e.target.value)}
                    className="flex-1 min-w-[200px] rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs"
                  >
                    <option value="">Assign Appellate / Admin Officer...</option>
                    {officers.map((o) => (
                      <option key={o.id} value={o.id} disabled={o.has_conflict}>
                        {o.name} ({o.role}){o.has_conflict ? ' [Conflict: Original Handler/ATR]' : ''}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy || !assignOfficerId}
                    onClick={handleAssign}
                    className="btn-gis-primary text-xs !py-2 !px-4"
                  >
                    Assign
                  </button>
                </div>
              )}

              {/* Record Appellate Decision */}
              <form onSubmit={handleDecision} className="p-4 rounded-xl border border-[#EAEEF4] space-y-3">
                <h3 className="text-xs font-black uppercase text-[#64748B]">Update Appeal Status / Decision</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value)}
                    className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs font-bold"
                  >
                    <option value="UNDER_REVIEW">Mark Under Review</option>
                    <option value="AWAITING_CITIZEN_RESPONSE">Request Additional Citizen Info</option>
                    <option value="APPROVED">Approve Appeal (Reopen Grievance)</option>
                    <option value="REJECTED">Reject Appeal</option>
                  </select>
                </div>

                {nextStatus === 'AWAITING_CITIZEN_RESPONSE' && (
                  <input
                    type="text"
                    value={additionalInfoReq}
                    onChange={(e) => setAdditionalInfoReq(e.target.value)}
                    placeholder="Question or document request shown to citizen..."
                    className="w-full rounded-xl border border-purple-200 bg-purple-50/40 px-3 py-2 text-xs"
                  />
                )}

                <textarea
                  required
                  minLength={5}
                  rows={2}
                  value={decisionReason}
                  onChange={(e) => setDecisionReason(e.target.value)}
                  placeholder="Mandatory decision reason / official remarks (min 5 chars)..."
                  className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
                />

                <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2 !px-4">
                  Submit Appellate Decision
                </button>
              </form>

              {/* Structured Independent Appellate Reviews */}
              {appealReviews.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-black uppercase text-[#64748B] flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-emerald-700" />
                    Independent Appellate Reviews ({appealReviews.length})
                  </h3>
                  {appealReviews.map((rev) => (
                    <div key={rev.id} className="text-xs p-3 rounded-xl bg-emerald-50/40 border border-emerald-200 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[#1A202C]">
                          {rev.decision.replace(/_/g, ' ')} — {rev.reviewer_name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          {rev.conflict_checked ? 'Conflict-Free Verified' : 'Checked'}
                        </span>
                      </div>
                      <p className="text-[#334155]">{rev.explanation}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* History */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase text-[#64748B]">Appeal Audit Timeline</h3>
                {selected.history.map((h) => (
                  <div key={h.id} className="text-xs p-2.5 rounded-lg bg-[#F8FAFC] border border-[#EAEEF4] flex justify-between gap-2">
                    <div>
                      <span className="font-bold text-[#1A202C]">{h.new_status.replace(/_/g, ' ')}</span>{' '}
                      <span className="text-[#64748B]">({h.changed_by_name})</span>
                      {h.remarks && <p className="text-[#475569] mt-0.5">{h.remarks}</p>}
                    </div>
                    <span className="text-[11px] text-[#94A3B8] shrink-0">
                      {new Date(h.created_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AppealsManagementPage;
