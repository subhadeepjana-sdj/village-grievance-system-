import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { adminService } from '../services/adminService';
import GrievanceFeedbackSection from '../components/admin/GrievanceFeedbackSection';
import StatusBadge from '../components/StatusBadge';
import panchayatHeroBg from '../assets/panchayat-hero-bg.jpg';
import { KpiCard, Card, CardHeader, CardTitle, CardDescription, CardContent, Badge, Button } from '../components/ui';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Flame,
  History,
  Layers,
  MapPin,
  Radio,
  RefreshCw,
  RotateCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const RANGE_OPTIONS = [
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: '90d', label: 'Last 90 days' },
  { id: '12m', label: 'Last 12 months' },
  { id: 'custom', label: 'Custom range' },
];

const STATUS_COLORS = {
  RESOLVED: '#12B886',
  CLOSED: '#10B981',
  IN_PROGRESS: '#22B8CF',
  UNDER_REVIEW: '#4338CA',
  ASSIGNED: '#6C5CE7',
  SUBMITTED: '#F59E0B',
  ACKNOWLEDGED: '#38BDF8',
  AWAITING_CITIZEN_RESPONSE: '#A855F7',
  ESCALATED: '#F43F5E',
  REJECTED: '#EF4444',
  REOPENED: '#FB923C',
  APPEALED: '#8B5CF6',
};

const formatDelta = (deltaPct) => {
  if (deltaPct === null || deltaPct === undefined) return null;
  const sign = deltaPct > 0 ? '+' : '';
  return `${sign}${deltaPct}% vs prior period`;
};

export const AdminDashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [nowClock, setNowClock] = useState(() => new Date());
  const [range, setRange] = useState('30d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const [dashSummary, setDashSummary] = useState(null);
  const [dashTrends, setDashTrends] = useState({ trends_over_time: [], monthly_resolution_trends: [] });
  const [dashDist, setDashDist] = useState({ department_distribution: [], status_distribution: [], village_statistics: [] });
  const [activities, setActivities] = useState([]);
  const [stats, setStats] = useState(null);
  const [allComplaints, setAllComplaints] = useState([]);
  const [verifOverview, setVerifOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [tableSearch, setTableSearch] = useState('');
  const [tableStatus, setTableStatus] = useState('ALL');

  useEffect(() => {
    const id = window.setInterval(() => setNowClock(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const fetchData = useCallback(async () => {
    if (range === 'custom' && (!customFrom || !customTo)) return;
    setRefreshing(true);
    const params = {
      range,
      date_from: range === 'custom' ? customFrom : undefined,
      date_to: range === 'custom' ? customTo : undefined,
    };

    try {
      const [sumRes, trRes, distRes, actRes, statsRes, compRes, verifRes] = await Promise.allSettled([
        adminService.getDashboardSummary(params),
        adminService.getDashboardTrends(params),
        adminService.getDashboardDepartments(params),
        adminService.getAdminActivities(12),
        api.get('/admin/statistics'),
        api.get('/complaints'),
        adminService.getVerificationOverview(),
      ]);

      if (sumRes.status === 'fulfilled') setDashSummary(sumRes.value);
      if (trRes.status === 'fulfilled' && trRes.value) setDashTrends(trRes.value);
      if (distRes.status === 'fulfilled' && distRes.value) setDashDist(distRes.value);
      if (actRes.status === 'fulfilled' && actRes.value?.items) setActivities(actRes.value.items);
      if (statsRes.status === 'fulfilled' && statsRes.value?.data) setStats(statsRes.value.data);
      if (compRes.status === 'fulfilled' && Array.isArray(compRes.value?.data)) setAllComplaints(compRes.value.data);
      if (verifRes.status === 'fulfilled' && verifRes.value) setVerifOverview(verifRes.value);
    } catch (err) {
      console.error('Error loading admin dashboard:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [range, customFrom, customTo]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const kpis = dashSummary?.kpis || {};
  const isOverdueComplaint = (c) =>
    Boolean(
      c.expected_resolution_date &&
        !['RESOLVED', 'CLOSED', 'REJECTED'].includes(c.status) &&
        new Date(c.expected_resolution_date) < new Date()
    );

  const filteredTableComplaints = useMemo(() => {
    return allComplaints
      .filter((c) => {
        const q = tableSearch.toLowerCase().trim();
        const matchesQ =
          !q ||
          (c.complaint_number || '').toLowerCase().includes(q) ||
          (c.title || '').toLowerCase().includes(q) ||
          (c.citizen_name || '').toLowerCase().includes(q) ||
          (c.category || '').toLowerCase().includes(q) ||
          (c.department_name || '').toLowerCase().includes(q);
        if (!matchesQ) return false;
        if (tableStatus === 'PENDING') return ['SUBMITTED', 'ACKNOWLEDGED', 'ASSIGNED', 'REOPENED', 'APPEALED'].includes(c.status);
        if (tableStatus === 'IN_PROGRESS') return ['UNDER_REVIEW', 'IN_PROGRESS', 'AWAITING_CITIZEN_RESPONSE', 'ESCALATED'].includes(c.status);
        if (tableStatus === 'OVERDUE') return isOverdueComplaint(c);
        if (tableStatus === 'SOLVED') return ['RESOLVED', 'CLOSED'].includes(c.status);
        return true;
      })
      .slice(0, 8);
  }, [allComplaints, tableSearch, tableStatus]);

  const formattedClock = nowClock.toLocaleString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="space-y-6 w-full max-w-[1440px] mx-auto">
      {/* A. Welcome Banner with Gram Panchayat Illustration & Quick Actions */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="relative rounded-3xl overflow-hidden shadow-xl border border-cyan-400/20 bg-[#171B3A]"
      >
        <img
          src={panchayatHeroBg}
          alt="Gram Panchayat administrative backdrop"
          className="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity pointer-events-none select-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#171B3A]/95 via-[#171B3A]/88 to-[#283063]/80 pointer-events-none"
        />

        <div className="relative p-6 sm:p-8 flex flex-col xl:flex-row xl:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 text-[10.5px] font-extrabold uppercase tracking-wider">
                <span className="w-2 h-2 rounded-full bg-teal-400 animate-pulse" />
                Gram Panchayat Command Overview
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                <Calendar className="w-3.5 h-3.5 text-cyan-300" />
                {formattedClock}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              Welcome back, {user?.name || 'Administrator'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
              Live database telemetry across{' '}
              <strong className="text-cyan-300">{kpis.total_complaints?.value ?? 0}</strong> grievances in the active window,{' '}
              <strong className="text-rose-300">{kpis.overdue_complaints?.value ?? 0}</strong> overdue SLA alerts, and{' '}
              <strong className="text-teal-300">{verifOverview?.verification_pass_rate ?? stats?.ai_statistics?.supported_percentage ?? 0}%</strong> NLI verification pass rate.
            </p>
          </div>

          {/* 5 Mandatory Quick Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 xl:max-w-lg xl:justify-end">
            <Button variant="cyan" size="sm" onClick={() => navigate('/admin/complaints')}>
              <FileText className="w-3.5 h-3.5" />
              View Complaints
            </Button>
            <Button variant="teal" size="sm" onClick={() => navigate('/admin/live-monitoring')}>
              <Activity className="w-3.5 h-3.5" />
              Live Monitoring
            </Button>
            <Button variant="primary" size="sm" onClick={() => navigate('/admin/reports')}>
              <BarChart3 className="w-3.5 h-3.5" />
              Generate Report
            </Button>
            <Button variant="secondary" size="sm" onClick={() => navigate('/department/dashboard')}>
              <Building2 className="w-3.5 h-3.5" />
              Manage Departments
            </Button>
            <Button variant="secondary" size="sm" onClick={() => navigate('/admin/ai-monitoring?tab=verification')}>
              <ShieldCheck className="w-3.5 h-3.5" />
              AI Verification Center
            </Button>
            <button
              type="button"
              onClick={fetchData}
              disabled={refreshing}
              aria-label="Refresh dashboard"
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-cyan-300' : ''}`} />
            </button>
          </div>
        </div>
      </motion.section>

      {/* Date Range Filters for KPIs & Charts */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-[#171B3A] border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-2">
            Timeframe:
          </span>
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRange(opt.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                range === opt.id
                  ? 'bg-gradient-to-r from-[#4338CA] to-[#6C5CE7] text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-[#1E244D] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#283063]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {range === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              aria-label="Custom start date"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] px-3 py-1.5 font-medium"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              aria-label="Custom end date"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] px-3 py-1.5 font-medium"
            />
          </div>
        )}
      </div>

      {/* B. 6 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <KpiCard
          title="Total Complaints"
          value={kpis.total_complaints?.value ?? 0}
          subtitle={formatDelta(kpis.total_complaints?.delta_pct) || `In ${range} window`}
          badge="All Recorded"
          icon={Layers}
          accent="navy"
          onClick={() => setTableStatus('ALL')}
          active={tableStatus === 'ALL'}
        />
        <KpiCard
          title="Resolved Complaints"
          value={kpis.resolved_complaints?.value ?? 0}
          subtitle={formatDelta(kpis.resolved_complaints?.delta_pct) || 'Resolved / Closed'}
          badge="Closed SLA"
          icon={CheckCircle2}
          accent="teal"
          onClick={() => setTableStatus('SOLVED')}
          active={tableStatus === 'SOLVED'}
        />
        <KpiCard
          title="Pending Complaints"
          value={kpis.pending_complaints?.value ?? 0}
          subtitle={formatDelta(kpis.pending_complaints?.delta_pct) || 'Awaiting triage'}
          badge="Queue"
          icon={Clock}
          accent="amber"
          onClick={() => setTableStatus('PENDING')}
          active={tableStatus === 'PENDING'}
        />
        <KpiCard
          title="In-Progress"
          value={kpis.in_progress_complaints?.value ?? 0}
          subtitle={formatDelta(kpis.in_progress_complaints?.delta_pct) || 'Field investigation'}
          badge="Active"
          icon={RotateCw}
          accent="cyan"
          onClick={() => setTableStatus('IN_PROGRESS')}
          active={tableStatus === 'IN_PROGRESS'}
        />
        <KpiCard
          title="Overdue Complaints"
          value={kpis.overdue_complaints?.value ?? 0}
          subtitle={formatDelta(kpis.overdue_complaints?.delta_pct) || 'Breached SLA target'}
          badge={(kpis.overdue_complaints?.value ?? 0) > 0 ? 'Escalate' : 'Zero SLA Breach'}
          icon={Flame}
          accent="rose"
          onClick={() => setTableStatus('OVERDUE')}
          active={tableStatus === 'OVERDUE'}
        />
        <KpiCard
          title="New Today"
          value={kpis.new_complaints_today?.value ?? 0}
          subtitle={formatDelta(kpis.new_complaints_today?.delta_pct) || 'Submitted since 00:00'}
          badge="Today"
          icon={Radio}
          accent="violet"
          onClick={() => navigate('/admin/live-monitoring')}
        />
      </div>

      {/* C1. Charts Row 1: Trends Over Time & Department Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Complaint Trends Over Time</CardTitle>
              <CardDescription>Daily intake vs resolved &amp; pending volume in selected range</CardDescription>
            </div>
            <Badge variant="cyan">Trends</Badge>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">Loading trend telemetry...</div>
            ) : (dashTrends.trends_over_time || []).length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                No complaints submitted inside this date window.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dashTrends.trends_over_time} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dashSubGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6C5CE7" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#6C5CE7" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="dashResGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#12B886" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#12B886" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.16)" />
                  <XAxis dataKey="date" tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#171B3A', borderColor: '#22B8CF', borderRadius: 12, color: '#F8FAFC', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="submitted" name="Submitted" stroke="#6C5CE7" strokeWidth={2.4} fill="url(#dashSubGrad)" />
                  <Area type="monotone" dataKey="resolved" name="Resolved" stroke="#12B886" strokeWidth={2.4} fill="url(#dashResGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#6C5CE7]" />
                Department-wise Distribution
              </CardTitle>
              <CardDescription>Open vs resolved across Panchayat departments</CardDescription>
            </div>
            <Link to="/department/dashboard" className="text-xs font-bold text-[#22B8CF] hover:underline">
              Departments →
            </Link>
          </CardHeader>
          <CardContent className="h-72">
            {(dashDist.department_distribution || []).length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                No department assignments yet in this range.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dashDist.department_distribution.slice(0, 6)} layout="vertical" margin={{ top: 4, right: 16, left: 6, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.16)" />
                  <XAxis type="number" allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} />
                  <YAxis type="category" dataKey="short_name" width={115} tick={{ fill: '#94A3B8', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#171B3A', borderColor: '#6C5CE7', borderRadius: 12, color: '#F8FAFC', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="open" name="Active / Pending" stackId="a" fill="#4338CA" />
                  <Bar dataKey="resolved" name="Resolved" stackId="a" fill="#12B886" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* C2. Charts Row 2: Status Distribution, Village Statistics, Monthly Resolution Trends */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="text-sm">Complaint Status Distribution</CardTitle>
            <CardDescription>Breakdown by current workflow stage</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {(dashDist.status_distribution || []).length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                No status data in range.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={dashDist.status_distribution}
                    dataKey="count"
                    nameKey="label"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={3}
                  >
                    {dashDist.status_distribution.map((entry) => (
                      <Cell key={entry.status} fill={STATUS_COLORS[entry.status] || '#6C5CE7'} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ backgroundColor: '#171B3A', borderColor: '#22B8CF', borderRadius: 12, color: '#F8FAFC', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 10.5 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <MapPin className="w-4 h-4 text-[#22B8CF]" />
              Village-wise Statistics
            </CardTitle>
            <CardDescription>Grievances &amp; closures across wards/villages</CardDescription>
          </CardHeader>
          <CardContent className="h-64 overflow-y-auto space-y-2.5">
            {(dashDist.village_statistics || []).length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                No village statistics available.
              </div>
            ) : (
              dashDist.village_statistics.map((v) => {
                const pct = v.total > 0 ? Math.round((v.resolved / v.total) * 100) : 0;
                return (
                  <div key={v.village} className="p-3 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200/80 dark:border-slate-700/70 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between font-bold">
                      <span className="truncate text-slate-900 dark:text-white">{v.village}</span>
                      <span className="text-[#4338CA] dark:text-[#22B8CF]">{v.total} total</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-gradient-to-r from-[#22B8CF] to-[#12B886]" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex justify-between text-[10.5px] text-slate-500 dark:text-slate-400">
                      <span>Resolved: {v.resolved} ({pct}%)</span>
                      <span>Pending: {v.pending}</span>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="text-sm">Monthly Resolution Trends</CardTitle>
            <CardDescription>Monthly closures &amp; resolution rate %</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {(dashTrends.monthly_resolution_trends || []).length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                Monthly series builds as complaints close.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={dashTrends.monthly_resolution_trends} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.16)" />
                  <XAxis dataKey="month" tick={{ fill: '#94A3B8', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis yAxisId="left" allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 10 }} axisLine={false} />
                  <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fill: '#94A3B8', fontSize: 10 }} axisLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#171B3A', borderColor: '#12B886', borderRadius: 12, color: '#F8FAFC', fontSize: 12 }} />
                  <Bar yAxisId="left" dataKey="resolved" name="Resolved" fill="#22B8CF" radius={[4, 4, 0, 0]} />
                  <Line yAxisId="right" type="monotone" dataKey="rate_pct" name="Rate %" stroke="#12B886" strokeWidth={2.5} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* D. Complaint Management Queue + Unified Recent Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-8">
          <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <CardTitle>Recent Complaints Workspace</CardTitle>
              <CardDescription>Click any row to manage status, assignment, remarks, or ATR</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Search ID, citizen, dept..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-bold">
                {[
                  { id: 'ALL', label: 'All' },
                  { id: 'PENDING', label: 'Pending' },
                  { id: 'IN_PROGRESS', label: 'Active' },
                  { id: 'OVERDUE', label: 'Overdue' },
                  { id: 'SOLVED', label: 'Resolved' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTableStatus(tab.id)}
                    className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                      tableStatus === tab.id
                        ? 'bg-white dark:bg-[#171B3A] text-indigo-700 dark:text-cyan-300 shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-3">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-slate-500 dark:text-slate-400 font-bold border-b border-slate-100 dark:border-slate-800 text-[11px] uppercase tracking-wider">
                    <th className="py-3 pr-3">Complaint ID</th>
                    <th className="py-3 px-3">Citizen &amp; Subject</th>
                    <th className="py-3 px-3">Department</th>
                    <th className="py-3 px-3">SLA</th>
                    <th className="py-3 pl-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {filteredTableComplaints.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-xs text-slate-500">
                        No grievances match the active filter.
                      </td>
                    </tr>
                  ) : (
                    filteredTableComplaints.map((item) => {
                      const overdue = isOverdueComplaint(item);
                      return (
                        <tr
                          key={item.id}
                          onClick={() => navigate(`/admin/complaints/${item.id}`)}
                          className="hover:bg-slate-50 dark:hover:bg-[#1E244D]/65 transition cursor-pointer"
                        >
                          <td className="py-3.5 pr-3 font-mono font-extrabold text-[#4338CA] dark:text-[#22B8CF] whitespace-nowrap">
                            {item.complaint_number || `#${item.id}`}
                          </td>
                          <td className="py-3.5 px-3 max-w-xs">
                            <div className="font-bold text-slate-900 dark:text-white truncate">{item.title}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {item.citizen_name || 'Citizen'} · {item.category}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-slate-700 dark:text-slate-300">
                            {item.department_name || 'Unassigned'}
                          </td>
                          <td className="py-3.5 px-3">
                            {overdue ? (
                              <Badge variant="contradicted"><AlertTriangle className="w-3 h-3" /> Overdue</Badge>
                            ) : ['RESOLVED', 'CLOSED'].includes(item.status) ? (
                              <Badge variant="supported">Met SLA</Badge>
                            ) : (
                              <Badge variant="cyan">On Schedule</Badge>
                            )}
                          </td>
                          <td className="py-3.5 pl-3 text-right">
                            <StatusBadge status={item.status} />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="pt-4 flex items-center justify-between border-t border-slate-100 dark:border-slate-800 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                Showing {filteredTableComplaints.length} of {allComplaints.length} total complaints
              </span>
              <Link
                to="/admin/complaints"
                className="font-bold text-[#4338CA] dark:text-[#22B8CF] hover:underline inline-flex items-center gap-1"
              >
                Open Full Complaint Management Table <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </CardContent>
        </Card>

        {/* Recent Activity Feed */}
        <Card className="lg:col-span-4">
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm">
                <History className="w-4 h-4 text-[#22B8CF]" />
                Recent System Activity
              </CardTitle>
              <CardDescription>Submissions, assignments, appeals &amp; AI checks</CardDescription>
            </div>
            <Link to="/admin/live-monitoring" className="text-xs font-bold text-[#22B8CF] hover:underline">
              Live →
            </Link>
          </CardHeader>
          <CardContent className="pt-4 space-y-3 max-h-[420px] overflow-y-auto">
            {activities.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No recent system activity recorded.</p>
            ) : (
              activities.map((act) => (
                <div key={act.id} className="relative flex gap-3 text-xs pb-2.5 border-b border-slate-100 dark:border-slate-800/70 last:border-0">
                  <span
                    className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${
                      act.event_type === 'AI_VERIFICATION'
                        ? 'bg-[#6C5CE7]'
                        : act.event_type === 'COMPLAINT_RESOLVED'
                          ? 'bg-[#12B886]'
                          : act.event_type === 'APPEAL_SUBMITTED'
                            ? 'bg-amber-500'
                            : 'bg-[#22B8CF]'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white truncate">{act.title}</span>
                      {act.complaint_number && (
                        <Link
                          to={`/admin/complaints/${act.complaint_id || act.complaint_number}`}
                          className="font-mono text-[10.5px] font-bold text-[#4338CA] dark:text-[#22B8CF] hover:underline shrink-0"
                        >
                          {act.complaint_number}
                        </Link>
                      )}
                    </div>
                    {act.details && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">{act.details}</p>
                    )}
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      {act.department} · {act.timestamp ? new Date(act.timestamp).toLocaleString() : 'Recent'}
                    </span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Citizen Satisfaction & Department Ratings */}
      <GrievanceFeedbackSection />
    </div>
  );
};

export default AdminDashboard;
