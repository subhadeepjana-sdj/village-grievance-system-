import React, { useEffect, useState } from 'react';
import { Clock, Users, RefreshCw, AlertTriangle, Star } from 'lucide-react';
import analyticsService, {
  OfficerPerformanceResponse,
  PendingAgeAnalysisResponse,
} from '../../services/analyticsService';
import api from '../../api/client';
import { Link } from 'react-router-dom';

export const OperationsAnalyticsPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<'age' | 'officers'>('age');
  const [departments, setDepartments] = useState<Array<{ id: number; name: string }>>([]);
  const [deptId, setDeptId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [ageData, setAgeData] = useState<PendingAgeAnalysisResponse | null>(null);
  const [officerData, setOfficerData] = useState<OfficerPerformanceResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    const params = {
      department_id: deptId ? Number(deptId) : undefined,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
    };
    try {
      const [ageRes, offRes, depRes] = await Promise.all([
        analyticsService.getPendingAgeAnalysis(params).catch(() => null),
        analyticsService.getOfficerPerformance(params).catch(() => null),
        api.get('/departments').catch(() => ({ data: [] })),
      ]);
      setAgeData(ageRes);
      setOfficerData(offRes);
      setDepartments(depRes?.data || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [deptId, dateFrom, dateTo]);

  return (
    <div className="gis-card p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-[#1A202C]">
            Grievance Operations &amp; Accountability Analytics
          </h2>
          <p className="text-xs text-[#64748B]">
            Pending grievance aging buckets (0–30, 31–60, &gt;60 days) and Nodal Officer resolution performance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('age')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === 'age' ? 'bg-[#0047BA] text-white' : 'bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" /> Pending Age Analysis
          </button>
          <button
            type="button"
            onClick={() => setSubTab('officers')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === 'officers' ? 'bg-[#0047BA] text-white' : 'bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0]'
            }`}
          >
            <Users className="w-3.5 h-3.5" /> Officer Performance
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs bg-[#F8FAFC] p-3.5 rounded-xl border border-[#EAEEF4]">
        <select
          value={deptId}
          onChange={(e) => setDeptId(e.target.value)}
          className="rounded-lg border border-[#E2E8F0] px-3 py-2 bg-white"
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
          className="rounded-lg border border-[#E2E8F0] px-3 py-2 bg-white"
          title="From Created Date"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="rounded-lg border border-[#E2E8F0] px-3 py-2 bg-white"
          title="To Created Date"
        />
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 font-bold text-[#1A202C] hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Metrics
        </button>
      </div>

      {/* Pending Age Analysis */}
      {subTab === 'age' && ageData && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-white border border-[#EAEEF4]">
              <span className="text-[#64748B] block">Total Open</span>
              <span className="text-xl font-black text-[#1A202C]">{ageData.summary.total_open}</span>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200">
              <span className="text-emerald-800 block font-semibold">0 – 30 Days</span>
              <span className="text-xl font-black text-emerald-700">{ageData.summary.bucket_0_30_days}</span>
            </div>
            <div className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200">
              <span className="text-amber-800 block font-semibold">31 – 60 Days</span>
              <span className="text-xl font-black text-amber-700">{ageData.summary.bucket_31_60_days}</span>
            </div>
            <div className="p-3.5 rounded-xl bg-red-50/50 border border-red-200">
              <span className="text-red-800 block font-semibold">&gt; 60 Days (Critical)</span>
              <span className="text-xl font-black text-red-700">{ageData.summary.bucket_gt_60_days}</span>
            </div>
            <div className="p-3.5 rounded-xl bg-orange-50/50 border border-orange-200">
              <span className="text-orange-800 font-semibold flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Overdue SLA
              </span>
              <span className="text-xl font-black text-orange-700">{ageData.summary.overdue_sla_count}</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                  <th className="py-2 pr-3">Department</th>
                  <th className="py-2 px-2">0–30d</th>
                  <th className="py-2 px-2">31–60d</th>
                  <th className="py-2 px-2">&gt;60d</th>
                  <th className="py-2 px-2">Open Total</th>
                  <th className="py-2 pl-2">Overdue SLA</th>
                </tr>
              </thead>
              <tbody>
                {ageData.by_department.map((d) => (
                  <tr key={d.department_name} className="border-b border-[#F1F5F9]">
                    <td className="py-2 pr-3 font-bold text-[#1A202C]">{d.department_name}</td>
                    <td className="py-2 px-2 text-emerald-700 font-semibold">{d.bucket_0_30_days}</td>
                    <td className="py-2 px-2 text-amber-700 font-semibold">{d.bucket_31_60_days}</td>
                    <td className="py-2 px-2 text-red-700 font-bold">{d.bucket_gt_60_days}</td>
                    <td className="py-2 px-2 font-bold">{d.total_open}</td>
                    <td className="py-2 pl-2 text-orange-700 font-bold">{d.overdue_sla_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {ageData.oldest_open.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-black uppercase text-[#64748B]">Oldest Open Grievances</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                {ageData.oldest_open.slice(0, 6).map((c) => (
                  <Link
                    key={c.complaint_id}
                    to={`/admin/complaints/${c.complaint_number}`}
                    className="p-3 rounded-xl border border-[#EAEEF4] bg-[#F8FAFC] hover:border-[#0047BA] flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-mono font-bold text-[#0047BA]">{c.complaint_number}</span>
                      <p className="text-[#475569]">{c.department_name} • {c.category}</p>
                    </div>
                    <span className={`font-black px-2 py-0.5 rounded-full ${c.age_days > 60 ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>
                      {c.age_days}d open
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Officer Performance Monitoring */}
      {subTab === 'officers' && officerData && (
        <div className="space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                  <th className="py-2 pr-3">Officer &amp; Role</th>
                  <th className="py-2 px-2">Assigned</th>
                  <th className="py-2 px-2">Resolved</th>
                  <th className="py-2 px-2">Pending</th>
                  <th className="py-2 px-2">Overdue</th>
                  <th className="py-2 px-2">Avg Disposal</th>
                  <th className="py-2 px-2">Citizen Rating</th>
                  <th className="py-2 pl-2">Escalations</th>
                </tr>
              </thead>
              <tbody>
                {officerData.officers.map((o) => (
                  <tr key={o.officer_id} className="border-b border-[#F1F5F9]">
                    <td className="py-2.5 pr-3">
                      <p className="font-bold text-[#1A202C]">{o.officer_name}</p>
                      <p className="text-[11px] text-[#64748B]">
                        {o.designation} {o.department_name ? `• ${o.department_name}` : ''}
                      </p>
                    </td>
                    <td className="py-2.5 px-2 font-bold">{o.assigned_count}</td>
                    <td className="py-2.5 px-2 text-emerald-700 font-bold">{o.resolved_count} ({o.resolution_rate_pct}%)</td>
                    <td className="py-2.5 px-2 text-amber-700 font-bold">{o.pending_count}</td>
                    <td className="py-2.5 px-2 text-red-700 font-bold">{o.overdue_count}</td>
                    <td className="py-2.5 px-2 font-mono">{o.avg_resolution_hours !== null && o.avg_resolution_hours !== undefined ? `${o.avg_resolution_hours}h` : '—'}</td>
                    <td className="py-2.5 px-2">
                      {o.avg_citizen_rating !== null && o.avg_citizen_rating !== undefined ? (
                        <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400" /> {o.avg_citizen_rating}/5 ({o.feedback_count})
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 pl-2 font-bold text-[#475569]">{o.escalations_against}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#EAEEF4] text-[11px] text-[#64748B] space-y-0.5">
            {Object.entries(officerData.formula_notes).map(([k, v]) => (
              <p key={k}>
                <strong className="text-[#1A202C]">{k}:</strong> {v}
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default OperationsAnalyticsPanel;
