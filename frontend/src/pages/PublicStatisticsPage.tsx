import React, { useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, Clock, Scale, Star, ShieldCheck, RefreshCw } from 'lucide-react';
import analyticsService, { PublicStatisticsResponse } from '../services/analyticsService';

export const PublicStatisticsPage: React.FC = () => {
  const [stats, setStats] = useState<PublicStatisticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await analyticsService.getPublicStatistics();
      setStats(data);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Could not load public statistics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="max-w-6xl mx-auto space-y-6 py-4">
      <div className="gis-card p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F0FE] text-[#0047BA] text-[11px] font-bold uppercase tracking-wider">
            <BarChart3 className="w-3.5 h-3.5" /> Public Transparency Portal
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#1A202C] tracking-tight">
            Village Grievance Disposal Statistics
          </h1>
          <p className="text-xs text-[#64748B]">
            Live privacy-safe aggregate redressal performance across departments. Zero personal citizen data or raw complaints are exposed.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#E2E8F0] text-xs font-bold text-[#1A202C] hover:bg-[#F8FAFC] cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Live Counts
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold">
          {error}
        </div>
      )}

      {loading && !stats && (
        <div className="gis-card p-10 text-center text-xs text-[#64748B]">
          Computing live aggregate disposal statistics...
        </div>
      )}

      {stats && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="gis-card p-5 space-y-1">
              <span className="text-[11px] font-bold uppercase text-[#64748B]">Total Received</span>
              <p className="text-2xl font-black text-[#1A202C]">{stats.total_received}</p>
            </div>
            <div className="gis-card p-5 space-y-1">
              <span className="text-[11px] font-bold uppercase text-[#64748B] flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Disposed
              </span>
              <p className="text-2xl font-black text-emerald-700">
                {stats.resolved_count + stats.closed_count}
              </p>
              <span className="text-[11px] text-emerald-700 font-semibold">
                {stats.disposal_rate_pct}% disposal rate
              </span>
            </div>
            <div className="gis-card p-5 space-y-1">
              <span className="text-[11px] font-bold uppercase text-[#64748B] flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-amber-600" /> Open Pending
              </span>
              <p className="text-2xl font-black text-amber-700">{stats.pending_count}</p>
            </div>
            <div className="gis-card p-5 space-y-1">
              <span className="text-[11px] font-bold uppercase text-[#64748B]">Avg Disposal Time</span>
              <p className="text-2xl font-black text-[#0047BA]">
                {stats.avg_resolution_hours !== null && stats.avg_resolution_hours !== undefined
                  ? `${stats.avg_resolution_hours}h`
                  : 'N/A'}
              </p>
            </div>
            <div className="gis-card p-5 space-y-1">
              <span className="text-[11px] font-bold uppercase text-[#64748B] flex items-center gap-1">
                <Star className="w-3.5 h-3.5 text-amber-500" /> Citizen Rating
              </span>
              <p className="text-2xl font-black text-[#1A202C]">
                {stats.avg_satisfaction_rating !== null && stats.avg_satisfaction_rating !== undefined
                  ? `${stats.avg_satisfaction_rating}/5`
                  : 'No Ratings'}
              </p>
              <span className="text-[11px] text-[#64748B]">{stats.feedback_count} response(s)</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="gis-card p-6 space-y-3 overflow-x-auto">
              <h2 className="text-sm font-black text-[#1A202C]">Department-Wise Disposal Summary</h2>
              {stats.department_breakdown.length === 0 ? (
                <p className="text-xs text-[#64748B]">No grievances recorded yet.</p>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                      <th className="py-2 pr-3">Department</th>
                      <th className="py-2 px-2">Received</th>
                      <th className="py-2 px-2">Disposed</th>
                      <th className="py-2 px-2">Pending</th>
                      <th className="py-2 pl-2">Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.department_breakdown.map((d) => (
                      <tr key={d.department_name} className="border-b border-[#F1F5F9]">
                        <td className="py-2.5 pr-3 font-bold text-[#1A202C]">{d.department_name}</td>
                        <td className="py-2.5 px-2">{d.received}</td>
                        <td className="py-2.5 px-2 text-emerald-700 font-bold">{d.disposed}</td>
                        <td className="py-2.5 px-2 text-amber-700 font-bold">{d.pending}</td>
                        <td className="py-2.5 pl-2 font-mono font-bold text-[#0047BA]">
                          {d.disposal_rate_pct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="gis-card p-6 space-y-4">
              <h2 className="text-sm font-black text-[#1A202C] flex items-center gap-2">
                <Scale className="w-4 h-4 text-[#0047BA]" /> Appeals &amp; Methodology
              </h2>
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#EAEEF4]">
                  <span className="text-[#64748B] block">Total Appeals</span>
                  <span className="text-lg font-black text-[#1A202C]">{stats.appeal_total}</span>
                </div>
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#EAEEF4]">
                  <span className="text-[#64748B] block">Decided</span>
                  <span className="text-lg font-black text-emerald-700">{stats.appeal_resolved}</span>
                </div>
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#EAEEF4]">
                  <span className="text-[#64748B] block">In Review</span>
                  <span className="text-lg font-black text-amber-700">{stats.appeal_open}</span>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#EFF5EF] border border-[#DDE8DD] text-[11px] text-[#153D32] space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" /> Transparency &amp; Privacy Guarantee
                </p>
                {Object.entries(stats.formula_notes).map(([k, v]) => (
                  <p key={k}>
                    <strong>{k}:</strong> {v}
                  </p>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default PublicStatisticsPage;
