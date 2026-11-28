import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Star, AlertTriangle, CheckCircle2, Building2, MessageSquare, Send } from 'lucide-react';
import api from '../../api/client';
import grievanceLifecycleService, {
  GrievanceFeedbackItem,
  GrievanceFeedbackStats,
} from '../../services/grievanceLifecycleService';

export const GrievanceFeedbackSection: React.FC = () => {
  const [stats, setStats] = useState<GrievanceFeedbackStats | null>(null);
  const [items, setItems] = useState<GrievanceFeedbackItem[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: number; name: string }>>([]);

  const [deptFilter, setDeptFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [negativeOnly, setNegativeOnly] = useState(false);

  const [noteById, setNoteById] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const loadFeedback = async () => {
    setLoading(true);
    try {
      const params: any = {};
      if (deptFilter) params.department_id = Number(deptFilter);
      if (dateFrom) params.date_from = new Date(dateFrom).toISOString();
      if (dateTo) params.date_to = new Date(dateTo).toISOString();
      if (negativeOnly) params.negative_only = true;

      const [st, list, depts] = await Promise.all([
        grievanceLifecycleService.getAdminComplaintFeedbackStats(params),
        grievanceLifecycleService.getAdminComplaintFeedback(params),
        api.get('/departments'),
      ]);
      setStats(st);
      setItems(list);
      setDepartments(depts?.data || []);
    } catch (err) {
      console.error('Failed to load grievance satisfaction data', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFeedback();
  }, [deptFilter, dateFrom, dateTo, negativeOnly]);

  const handleSaveNote = async (feedbackId: number) => {
    const note = (noteById[feedbackId] || '').trim();
    if (note.length < 3) return;
    setSavingId(feedbackId);
    try {
      await grievanceLifecycleService.reviewComplaintFeedback(feedbackId, note);
      setNoteById((prev) => ({ ...prev, [feedbackId]: '' }));
      await loadFeedback();
    } catch (err) {
      console.error('Failed to save review note', err);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl p-6 border border-[#EAEEF4] shadow-xs space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#0047BA]">
            Grievance Resolution Quality (Citizen Ratings)
          </span>
          <h3 className="text-lg font-black text-[#1A202C]">
            Citizen Satisfaction &amp; Department Ratings
          </h3>
          <p className="text-xs text-[#64748B]">
            Tracks resolved grievance ratings (1–5 stars) and unresolved/negative alerts separately from AI answer feedback.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="rounded-xl border border-[#E2E8F0] px-3 py-1.5"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-xl border border-[#E2E8F0] px-2.5 py-1.5"
            title="From date"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded-xl border border-[#E2E8F0] px-2.5 py-1.5"
            title="To date"
          />
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E2E8F0] cursor-pointer font-semibold">
            <input
              type="checkbox"
              checked={negativeOnly}
              onChange={(e) => setNegativeOnly(e.target.checked)}
            />
            Negative Alerts Only
          </label>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#EAEEF4]">
          <div className="text-[#64748B]">Total Ratings</div>
          <div className="text-2xl font-black text-[#1A202C] mt-1">{stats?.total_feedback ?? 0}</div>
        </div>
        <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200">
          <div className="text-amber-800 font-semibold">Average Rating</div>
          <div className="text-2xl font-black text-amber-700 mt-1 flex items-center gap-1">
            {stats?.average_rating?.toFixed(2) ?? '0.00'} <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200">
          <div className="text-emerald-800 font-semibold">Verified Resolved</div>
          <div className="text-2xl font-black text-emerald-700 mt-1">{stats?.resolved_yes_count ?? 0}</div>
        </div>
        <div className="p-3.5 rounded-xl bg-red-50/60 border border-red-200">
          <div className="text-red-700 font-semibold">Negative / Flagged</div>
          <div className="text-2xl font-black text-red-700 mt-1">{stats?.negative_feedback_count ?? 0}</div>
        </div>
      </div>

      {/* Department Averages */}
      {stats && stats.by_department.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {stats.by_department.map((dept, i) => (
            <div key={i} className="p-3.5 rounded-xl border border-[#EAEEF4] bg-[#F8FAFC] text-xs space-y-1">
              <div className="flex items-center justify-between font-bold text-[#1A202C]">
                <span className="inline-flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-[#0047BA]" /> {dept.department_name}
                </span>
                <span className="text-amber-700">{dept.average_rating.toFixed(1)} ★</span>
              </div>
              <div className="text-[11px] text-[#64748B] flex justify-between">
                <span>{dept.total_ratings} review(s)</span>
                <span>{dept.resolved_yes_percentage.toFixed(0)}% actually resolved</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Feedback Feed */}
      {loading ? (
        <div className="text-center py-6 text-xs text-[#64748B]">Loading citizen satisfaction reviews...</div>
      ) : items.length === 0 ? (
        <div className="text-center py-8 text-xs text-[#64748B] border border-dashed border-[#E2E8F0] rounded-xl">
          No citizen satisfaction feedback recorded for the selected filters yet.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className={`p-4 rounded-xl border text-xs space-y-2 ${
                item.flagged_negative
                  ? 'border-red-200 bg-red-50/40'
                  : 'border-[#EAEEF4] bg-[#F8FAFC]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/admin/complaints/${item.complaint_id}`}
                    className="font-mono font-bold text-[#0047BA] hover:underline"
                  >
                    {item.complaint_number || `#${item.complaint_id}`}
                  </Link>
                  <span className="font-bold text-[#1A202C]">{item.complaint_title}</span>
                  <span className="text-[#64748B]">• {item.department_name || 'Department'}</span>
                  {item.flagged_negative && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold text-[10px]">
                      <AlertTriangle className="w-3 h-3" /> Negative Alert
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 font-bold">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`w-3.5 h-3.5 ${
                        s <= item.rating ? 'text-amber-400 fill-amber-400' : 'text-slate-300'
                      }`}
                    />
                  ))}
                  <span className="ml-1">{item.rating}/5</span>
                </div>
              </div>

              {item.comment && <p className="text-[#334155]">{item.comment}</p>}

              {item.admin_review_note ? (
                <div className="p-2.5 rounded-lg bg-white border border-blue-200 text-blue-900">
                  <span className="font-bold">Admin Review Note:</span> {item.admin_review_note}
                </div>
              ) : (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Record admin review / follow-up note..."
                    value={noteById[item.id] || ''}
                    onChange={(e) => setNoteById((p) => ({ ...p, [item.id]: e.target.value }))}
                    className="flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={savingId === item.id}
                    onClick={() => handleSaveNote(item.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#0047BA] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Send className="w-3 h-3" /> Save Note
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default GrievanceFeedbackSection;
