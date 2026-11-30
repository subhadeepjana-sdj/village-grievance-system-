import React, { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import api from '../api/client';
import { adminService } from '../services/adminService';
import GrievanceFeedbackSection from '../components/admin/GrievanceFeedbackSection';
import StatusBadge from '../components/StatusBadge';
import { KpiCard, Card, CardHeader, CardTitle, CardDescription, CardContent, Badge, Button } from '../components/ui';
import {
  Search,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Clock,
  RotateCw,
  Activity,
  Database,
  Building2,
  RefreshCw,
  ArrowUpRight,
  Layers,
  History,
  Flame,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';

const CHART_PALETTE = ['#06B6D4', '#7C3AED', '#14B8A6', '#F59E0B', '#3B82F6', '#F43F5E'];

export const AdminDashboard = () => {
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [allComplaints, setAllComplaints] = useState([]);
  const [feedbackStats, setFeedbackStats] = useState(null);
  const [verifOverview, setVerifOverview] = useState(null);
  const [auditEvents, setAuditEvents] = useState([]);
  const [mongoStatus, setMongoStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Complaint Management Table filters
  const [tableSearch, setTableSearch] = useState('');
  const [tableStatus, setTableStatus] = useState('ALL');

  const fetchData = async () => {
    setRefreshing(true);
    try {
      const [statsRes, complaintsRes, fbRes, verifRes, auditRes, mongoRes] = await Promise.allSettled([
        api.get('/admin/statistics'),
        api.get('/complaints'),
        api.get('/admin/feedback/stats'),
        adminService.getVerificationOverview(),
        adminService.listAuditEvents({ page: 1, page_size: 8 }),
        adminService.getMongoDBStatus(),
      ]);

      if (statsRes.status === 'fulfilled' && statsRes.value?.data) setStats(statsRes.value.data);
      if (complaintsRes.status === 'fulfilled' && Array.isArray(complaintsRes.value?.data)) {
        setAllComplaints(complaintsRes.value.data);
      }
      if (fbRes.status === 'fulfilled' && fbRes.value?.data) setFeedbackStats(fbRes.value.data);
      if (verifRes.status === 'fulfilled' && verifRes.value) setVerifOverview(verifRes.value);
      if (auditRes.status === 'fulfilled' && auditRes.value?.items) setAuditEvents(auditRes.value.items);
      if (mongoRes.status === 'fulfilled' && mongoRes.value) setMongoStatus(mongoRes.value);
    } catch (err) {
      console.error('Error loading dashboard telemetry:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const { summary, ai_statistics } = stats || {};
  const pendingCount =
    summary?.pending_complaints ??
    allComplaints.filter((c) => ['SUBMITTED', 'ACKNOWLEDGED', 'ASSIGNED'].includes(c.status)).length;
  const inProgressCount =
    summary?.in_progress_complaints ??
    allComplaints.filter((c) => ['UNDER_REVIEW', 'IN_PROGRESS', 'AWAITING_CITIZEN_RESPONSE'].includes(c.status)).length;
  const resolvedCount =
    summary?.resolved_complaints ??
    allComplaints.filter((c) => ['RESOLVED', 'CLOSED'].includes(c.status)).length;
  const totalComplaints = summary?.total_complaints ?? allComplaints.length;
  const serviceLevelPct = totalComplaints > 0 ? Math.round((resolvedCount / totalComplaints) * 1000) / 10 : 0;

  const isOverdueComplaint = (c) =>
    Boolean(
      c.expected_resolution_date &&
        !['RESOLVED', 'CLOSED', 'REJECTED'].includes(c.status) &&
        new Date(c.expected_resolution_date) < new Date()
    );

  const overdueCount = useMemo(() => allComplaints.filter(isOverdueComplaint).length, [allComplaints]);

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
        if (tableStatus === 'PENDING') return ['SUBMITTED', 'ACKNOWLEDGED', 'ASSIGNED'].includes(c.status);
        if (tableStatus === 'IN_PROGRESS') return ['UNDER_REVIEW', 'IN_PROGRESS', 'AWAITING_CITIZEN_RESPONSE'].includes(c.status);
        if (tableStatus === 'OVERDUE') return isOverdueComplaint(c);
        if (tableStatus === 'SOLVED') return ['RESOLVED', 'CLOSED'].includes(c.status);
        return true;
      })
      .slice(0, 8);
  }, [allComplaints, tableSearch, tableStatus]);

  const trendData = useMemo(() => {
    if (!allComplaints.length) return [];
    const byDate = {};
    for (const c of allComplaints) {
      const label = c.created_at
        ? new Date(c.created_at).toLocaleDateString('en-US', { month: 'short', day: '2-digit' })
        : 'Today';
      if (!byDate[label]) byDate[label] = { date: label, pending: 0, active: 0 };
      if (['SUBMITTED', 'ACKNOWLEDGED', 'ASSIGNED'].includes(c.status)) {
        byDate[label].pending += 1;
      } else {
        byDate[label].active += 1;
      }
    }
    return Object.values(byDate).reverse();
  }, [allComplaints]);

  const departmentChartData = useMemo(() => {
    if (!allComplaints.length) return [];
    const map = {};
    for (const c of allComplaints) {
      const dept = c.department_name || c.category || 'Unassigned';
      const shortName = dept.length > 18 ? `${dept.slice(0, 16)}…` : dept;
      if (!map[dept]) map[dept] = { name: shortName, fullName: dept, open: 0, resolved: 0, total: 0 };
      map[dept].total += 1;
      if (['RESOLVED', 'CLOSED'].includes(c.status)) {
        map[dept].resolved += 1;
      } else {
        map[dept].open += 1;
      }
    }
    return Object.values(map).sort((a, b) => b.total - a.total).slice(0, 6);
  }, [allComplaints]);

  const categoryStats = useMemo(() => {
    if (!allComplaints.length) return [];
    const counts = {};
    for (const c of allComplaints) {
      const cat = c.category || 'Other';
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count], idx) => ({
        name,
        count,
        percent: Math.round((count / allComplaints.length) * 100),
        color: CHART_PALETTE[idx % CHART_PALETTE.length],
      }));
  }, [allComplaints]);

  const timelineItems = useMemo(() => {
    if (auditEvents.length > 0) {
      return auditEvents.slice(0, 6).map((ev) => ({
        id: ev.id,
        title: `${ev.action} · ${ev.entity_type || 'SYSTEM'}`,
        subtitle: ev.description || `Actor: ${ev.actor_role || 'System'} · Trace ${ev.trace_id?.slice(0, 8)}`,
        time: ev.created_at ? new Date(ev.created_at).toLocaleString() : 'Recent',
        tone: ev.event_type?.includes('AI') ? 'violet' : 'cyan',
      }));
    }
    return allComplaints.slice(0, 5).map((c) => ({
      id: c.id,
      title: `${c.complaint_number} (${c.status})`,
      subtitle: `${c.title} — ${c.citizen_name || 'Citizen'}`,
      time: c.created_at ? new Date(c.created_at).toLocaleString() : 'Recent',
      tone: isOverdueComplaint(c) ? 'rose' : 'teal',
    }));
  }, [auditEvents, allComplaints]);

  return (
    <div className="space-y-6 w-full max-w-[1400px] mx-auto">
      {/* 1. Deep Navy Executive Live Monitoring Command Strip */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="navy-command-surface rounded-3xl p-6 sm:p-7 relative overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-navy-grid opacity-50 pointer-events-none"
        />
        <div className="relative flex flex-col xl:flex-row xl:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 text-[10.5px] font-extrabold uppercase tracking-wider">
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                Live Governance Command Center
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${
                  mongoStatus?.connected
                    ? 'bg-teal-500/15 text-teal-300 border-teal-400/30'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                <Database className="w-3 h-3" />
                {mongoStatus?.connected ? `MongoDB Connected (${mongoStatus.database})` : 'SQLite / Local Ledger'}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              Gram Panchayat Operations &amp; Hallucination Telemetry
            </h1>
            <p className="text-xs text-slate-300 max-w-2xl">
              Unified live visibility across citizen grievances, department SLA deadlines, and NLI cross-encoder claim verification.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {/* Live Verification Pill Summary */}
            <div className="px-4 py-2.5 rounded-2xl bg-white/8 border border-white/10 backdrop-blur-md flex items-center gap-4 text-xs">
              <div>
                <span className="text-[10px] uppercase text-slate-400 block font-bold">AI Queries</span>
                <span className="font-black text-white text-base">
                  {verifOverview?.total_interactions ?? ai_statistics?.total_ai_questions ?? 0}
                </span>
              </div>
              <div className="h-7 w-px bg-white/10" />
              <div>
                <span className="text-[10px] uppercase text-teal-300 block font-bold">Pass Rate</span>
                <span className="font-black text-teal-300 text-base">
                  {verifOverview?.verification_pass_rate ?? ai_statistics?.supported_percentage ?? 0}%
                </span>
              </div>
              <div className="h-7 w-px bg-white/10" />
              <div>
                <span className="text-[10px] uppercase text-rose-300 block font-bold">SLA Overdue</span>
                <span className="font-black text-rose-300 text-base">{overdueCount}</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button variant="cyan" size="sm" onClick={() => navigate('/admin/ai-monitoring')}>
                <Activity className="w-3.5 h-3.5" />
                Live Monitoring
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Button>
              <button
                type="button"
                onClick={fetchData}
                disabled={refreshing}
                aria-label="Refresh dashboard telemetry"
                className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-cyan-300' : ''}`} />
              </button>
            </div>
          </div>
        </div>
      </motion.section>

      {/* 2. Colorful SaaS KPI Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard
          title="Pending Triage"
          subtitle="Submitted / Acknowledged"
          value={pendingCount}
          badge="Needs Review"
          icon={Clock}
          accent="amber"
          onClick={() => setTableStatus('PENDING')}
          active={tableStatus === 'PENDING'}
          delay={0.03}
        />
        <KpiCard
          title="In Progress"
          subtitle="Field inspection active"
          value={inProgressCount}
          badge="Active"
          icon={RotateCw}
          accent="cyan"
          onClick={() => setTableStatus('IN_PROGRESS')}
          active={tableStatus === 'IN_PROGRESS'}
          delay={0.06}
        />
        <KpiCard
          title="Overdue SLA"
          subtitle="Exceeded expected deadline"
          value={overdueCount}
          badge={overdueCount > 0 ? 'Action Urgent' : 'On Track'}
          icon={Flame}
          accent="rose"
          onClick={() => setTableStatus('OVERDUE')}
          active={tableStatus === 'OVERDUE'}
          delay={0.09}
        />
        <KpiCard
          title="Solved & Closed"
          subtitle={`${resolvedCount} of ${totalComplaints} grievances`}
          value={`${serviceLevelPct}%`}
          badge="Resolution Rate"
          icon={CheckCircle2}
          accent="teal"
          onClick={() => setTableStatus('SOLVED')}
          active={tableStatus === 'SOLVED'}
          delay={0.12}
        />
        <KpiCard
          title="AI Verification"
          subtitle={`${feedbackStats?.total_feedback ?? 0} citizen feedback logs`}
          value={ai_statistics?.total_ai_questions ?? verifOverview?.total_interactions ?? 0}
          badge="Queries Audited"
          icon={ShieldCheck}
          accent="violet"
          onClick={() => navigate('/admin/ai-monitoring?tab=verification')}
          delay={0.15}
        />
      </div>

      {/* 3. Charts Row: Trend Area Chart + Department-Wise Bar Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Intake & Progress AreaChart */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Complaint Intake &amp; Redressal Velocity</CardTitle>
              <CardDescription>Live submission volume across Citizen &amp; Walk-in portals</CardDescription>
            </div>
            <Badge variant="cyan">Real-Time Feed</Badge>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Loading live telemetry...
              </div>
            ) : trendData.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <p className="text-sm font-bold">No Complaints Logged Yet</p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm">
                  Submissions from citizens sync automatically and appear here.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="adminCyanGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#06B6D4" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="adminVioletGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#7C3AED" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#7C3AED" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.16)" />
                  <XAxis dataKey="date" tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B132B',
                      borderColor: 'rgba(6, 182, 212, 0.35)',
                      borderRadius: '12px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="pending"
                    name="Pending / New"
                    stroke="#7C3AED"
                    strokeWidth={2.4}
                    fillOpacity={1}
                    fill="url(#adminVioletGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="active"
                    name="In Progress / Resolved"
                    stroke="#06B6D4"
                    strokeWidth={2.4}
                    fillOpacity={1}
                    fill="url(#adminCyanGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Department-Wise Breakdown BarChart */}
        <Card className="lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                Department Workload
              </CardTitle>
              <CardDescription>Open vs resolved grievances by assigned unit</CardDescription>
            </div>
            <Link
              to="/department/dashboard"
              className="text-xs font-bold text-cyan-600 dark:text-cyan-400 hover:underline"
            >
              Manage →
            </Link>
          </CardHeader>
          <CardContent className="h-72">
            {departmentChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                Department breakdown populates when complaints exist.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={departmentChartData} layout="vertical" margin={{ top: 5, right: 16, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.16)" />
                  <XAxis type="number" allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={110}
                    tick={{ fill: '#94A3B8', fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B132B',
                      borderColor: 'rgba(124, 58, 237, 0.35)',
                      borderRadius: '12px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="open" name="Active / Pending" stackId="a" fill="#7C3AED" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="resolved" name="Resolved" stackId="a" fill="#14B8A6" radius={[0, 6, 6, 0]}>
                    {departmentChartData.map((_, i) => (
                      <Cell key={i} fill="#14B8A6" />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 4. Interactive Complaint Management Table + Activity Timeline & Category Share */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Complaint Management Table */}
        <Card className="lg:col-span-8">
          <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <CardTitle>Complaint Management Queue</CardTitle>
              <CardDescription>Click any grievance row to assign officers, transfer, or record ATR</CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Search ID, citizen, dept..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111C3D] text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-bold">
                {[
                  { id: 'ALL', label: 'All' },
                  { id: 'PENDING', label: 'Pending' },
                  { id: 'IN_PROGRESS', label: 'Active' },
                  { id: 'OVERDUE', label: 'Overdue' },
                  { id: 'SOLVED', label: 'Solved' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTableStatus(tab.id)}
                    className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                      tableStatus === tab.id
                        ? 'bg-white dark:bg-[#1C2B59] text-indigo-700 dark:text-cyan-300 shadow-2xs'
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
                    <th className="py-3 pr-3">Tracking ID</th>
                    <th className="py-3 px-3">Citizen &amp; Issue</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">SLA Status</th>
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
                          className="hover:bg-slate-50 dark:hover:bg-[#111C3D]/70 transition cursor-pointer"
                        >
                          <td className="py-3.5 pr-3 font-mono font-extrabold text-indigo-700 dark:text-cyan-300 whitespace-nowrap">
                            {item.complaint_number || `#${item.id}`}
                          </td>
                          <td className="py-3.5 px-3 max-w-xs">
                            <div className="font-bold text-slate-900 dark:text-white truncate">{item.title}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {item.citizen_name || 'Citizen'} ·{' '}
                              {item.created_at ? new Date(item.created_at).toLocaleDateString() : 'Recent'}
                            </div>
                          </td>
                          <td className="py-3.5 px-3">
                            <Badge variant="default">{item.category || 'General'}</Badge>
                          </td>
                          <td className="py-3.5 px-3">
                            {overdue ? (
                              <Badge variant="contradicted">
                                <AlertTriangle className="w-3 h-3" /> Overdue
                              </Badge>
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
                Showing {filteredTableComplaints.length} of {totalComplaints} records
              </span>
              <Link
                to="/panchayat/dashboard"
                className="font-bold text-indigo-700 dark:text-cyan-300 hover:underline inline-flex items-center gap-1"
              >
                Open Full Panchayat Triage Workspace <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </CardContent>
        </Card>

        {/* Right Column: Activity Timeline + Category Share */}
        <div className="lg:col-span-4 space-y-6">
          {/* Activity Timeline */}
          <Card>
            <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
              <CardTitle className="flex items-center gap-2 text-sm">
                <History className="w-4 h-4 text-cyan-500" />
                Live Activity Timeline
              </CardTitle>
              <CardDescription>Recent governance &amp; pipeline trace events</CardDescription>
            </CardHeader>
            <CardContent className="pt-4 space-y-3.5">
              {timelineItems.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No recent system activity recorded.</p>
              ) : (
                timelineItems.map((act, idx) => (
                  <div key={act.id || idx} className="relative flex gap-3 text-xs">
                    <div className="flex flex-col items-center">
                      <span
                        className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${
                          act.tone === 'rose'
                            ? 'bg-rose-500'
                            : act.tone === 'violet'
                              ? 'bg-violet-500'
                              : act.tone === 'teal'
                                ? 'bg-teal-500'
                                : 'bg-cyan-500'
                        }`}
                      />
                      {idx < timelineItems.length - 1 && (
                        <span className="w-px flex-1 bg-slate-200 dark:bg-slate-800 mt-1" />
                      )}
                    </div>
                    <div className="pb-2 min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">{act.title}</div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">{act.subtitle}</p>
                      <span className="text-[10px] text-slate-400">{act.time}</span>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Category Share */}
          <Card>
            <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Layers className="w-4 h-4 text-violet-500" />
                Category Share
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-3">
              {categoryStats.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-4">No category data yet.</p>
              ) : (
                categoryStats.map((cat) => (
                  <div key={cat.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-slate-800 dark:text-slate-200 truncate">{cat.name}</span>
                      <span className="text-slate-500 dark:text-slate-400">{cat.percent}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${cat.percent}%`, backgroundColor: cat.color }}
                      />
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Citizen Satisfaction & Department Ratings */}
      <GrievanceFeedbackSection />
    </div>
  );
};

export default AdminDashboard;
