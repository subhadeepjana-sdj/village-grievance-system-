import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import api from '../../api/client';
import { adminService } from '../../services/adminService';
import analyticsService from '../../services/analyticsService';
import { useToast } from '../../context/ToastContext';
import { KpiCard, Card, CardHeader, CardTitle, CardDescription, CardContent, Badge, Button, Progress } from '../../components/ui';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Flame,
  Layers,
  MapPin,
  Printer,
  RefreshCw,
  ShieldCheck,
  Star,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const CATEGORIES = [
  'ALL',
  'Water Supply',
  'Sanitation',
  'Electricity',
  'Roads & Works',
  'Public Health & Clinics',
  'Govt Schemes',
  'Land & Revenue Records',
];

export const ReportsAnalyticsPage: React.FC = () => {
  const toast = useToast();

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [deptId, setDeptId] = useState('');
  const [villageId, setVillageId] = useState('');
  const [category, setCategory] = useState('ALL');
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');
  const [selectedAgeBucket, setSelectedAgeBucket] = useState<'0_30' | '31_60' | '61_90' | 'gt_90'>('0_30');

  const [departments, setDepartments] = useState<Array<{ id: number; name: string }>>([]);
  const [villages, setVillages] = useState<Array<{ id: number; name: string }>>([]);
  const [summaryData, setSummaryData] = useState<any>(null);
  const [deptData, setDeptData] = useState<any[]>([]);
  const [trendsData, setTrendsData] = useState<any>(null);
  const [officerData, setOfficerData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const loadMetadata = useCallback(async () => {
    const [dRes, vRes] = await Promise.allSettled([
      api.get('/departments'),
      adminService.listVillages(),
    ]);
    if (dRes.status === 'fulfilled' && Array.isArray(dRes.value?.data)) setDepartments(dRes.value.data);
    if (vRes.status === 'fulfilled' && Array.isArray(vRes.value)) setVillages(vRes.value);
  }, []);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    const params = {
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      department_id: deptId ? Number(deptId) : undefined,
      village_id: villageId ? Number(villageId) : undefined,
      category: category !== 'ALL' ? category : undefined,
    };
    try {
      const [sRes, dRes, tRes, oRes] = await Promise.allSettled([
        analyticsService.getReportsSummary(params),
        analyticsService.getReportsDepartments(params),
        analyticsService.getReportsTrends(params),
        analyticsService.getOfficerPerformance({
          department_id: deptId ? Number(deptId) : undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
        }),
      ]);
      if (sRes.status === 'fulfilled') setSummaryData(sRes.value);
      if (dRes.status === 'fulfilled') setDeptData(dRes.value?.departments || []);
      if (tRes.status === 'fulfilled') setTrendsData(tRes.value);
      if (oRes.status === 'fulfilled') setOfficerData(oRes.value);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, deptId, villageId, category]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const fetchExportRows = async () => {
    const res = await analyticsService.exportReportsJson({
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      department_id: deptId ? Number(deptId) : undefined,
      village_id: villageId ? Number(villageId) : undefined,
      category: category !== 'ALL' ? category : undefined,
    });
    return res.rows || [];
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const rows = await fetchExportRows();
      const headers = ['Complaint ID', 'Title', 'Category', 'Village', 'Location', 'Department', 'Status', 'Priority', 'Created At'];
      const lines = [
        headers.join(','),
        ...rows.map((r: any) =>
          [r.complaint_number, r.title, r.category, r.village, r.location, r.department, r.status, r.priority, r.created_at]
            .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
            .join(',')
        ),
      ];
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `village-grievance-report-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('CSV Report Exported', `Exported ${rows.length} filtered grievance records.`);
    } catch {
      toast.error('Export Failed', 'Could not export CSV report.');
    } finally {
      setExporting(false);
    }
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const rows = await fetchExportRows();
      const wb = XLSX.utils.book_new();
      const wsGrievances = XLSX.utils.json_to_sheet(rows);
      const wsDepts = XLSX.utils.json_to_sheet(deptData);
      XLSX.utils.book_append_sheet(wb, wsGrievances, 'Grievances');
      XLSX.utils.book_append_sheet(wb, wsDepts, 'Departments');
      XLSX.writeFile(wb, `village-grievance-analytics-${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success('Excel Workbook Exported', `Generated multi-sheet .xlsx report (${rows.length} rows).`);
    } catch {
      toast.error('Export Failed', 'Could not export Excel workbook.');
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      const rows = await fetchExportRows();
      const ov = summaryData?.overview || {};
      const doc = new jsPDF({ orientation: 'landscape' });
      doc.setFontSize(16);
      doc.text('Gram Panchayat Grievance Redressal — BI Analytics Report', 14, 16);
      doc.setFontSize(10);
      doc.text(
        `Generated: ${new Date().toLocaleString()} | Total: ${ov.total_complaints ?? 0} | Resolution Rate: ${ov.resolution_rate_pct ?? 0}% | Overdue: ${ov.overdue_complaints ?? 0}`,
        14,
        24
      );
      autoTable(doc, {
        startY: 30,
        head: [['ID', 'Title', 'Category', 'Village', 'Department', 'Status', 'Priority', 'Submitted']],
        body: rows.map((r: any) => [
          r.complaint_number,
          String(r.title || '').slice(0, 40),
          r.category,
          r.village,
          r.department,
          r.status,
          r.priority,
          r.created_at ? new Date(r.created_at).toLocaleDateString() : '',
        ]),
        styles: { fontSize: 8 },
        headStyles: { fillColor: [23, 27, 58] },
      });
      doc.save(`village-grievance-report-${new Date().toISOString().slice(0, 10)}.pdf`);
      toast.success('PDF Report Exported', `Downloaded printable analytics PDF (${rows.length} records).`);
    } catch {
      toast.error('Export Failed', 'Could not generate PDF report.');
    } finally {
      setExporting(false);
    }
  };

  const overview = summaryData?.overview || {};
  const satisfaction = summaryData?.citizen_satisfaction || {};
  const aiPerf = summaryData?.ai_performance || {};
  const trendSeries = trendsData?.[granularity] || [];
  const villagesReport = trendsData?.villages || [];
  const ageSummary = trendsData?.pending_age_drilldown?.summary || {};
  const ageDrilldownItems = trendsData?.pending_age_drilldown?.buckets?.[selectedAgeBucket] || [];

  return (
    <div className="space-y-6 w-full max-w-[1440px] mx-auto">
      {/* Executive BI Header & Export Controls */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="navy-command-surface rounded-3xl p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
      >
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="cyan">Business Intelligence &amp; Exports</Badge>
            <Badge variant="violet">Live Database Aggregations</Badge>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            Grievance &amp; AI Accountability Reports Center
          </h1>
          <p className="text-xs text-slate-300 max-w-2xl">
            Real-time analytics across resolution speed, pending SLA age drill-downs, village trends, citizen satisfaction ratings, and NLI hallucination metrics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden shrink-0">
          <Button variant="secondary" size="sm" onClick={handleExportPdf} disabled={exporting}>
            <FileText className="w-3.5 h-3.5" /> PDF
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportCsv} disabled={exporting}>
            <Download className="w-3.5 h-3.5" /> CSV
          </Button>
          <Button variant="teal" size="sm" onClick={handleExportExcel} disabled={exporting}>
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </Button>
          <Button variant="cyan" size="sm" onClick={() => window.print()}>
            <Printer className="w-3.5 h-3.5" /> Print
          </Button>
        </div>
      </motion.section>

      {/* Multi-Dimension Report Filters */}
      <div className="gis-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs print:hidden">
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="Filter start date"
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] px-3 py-2"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label="Filter end date"
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] px-3 py-2"
        />
        <select
          value={deptId}
          onChange={(e) => setDeptId(e.target.value)}
          aria-label="Filter by department"
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] px-3 py-2"
        >
          <option value="">All Departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          value={villageId}
          onChange={(e) => setVillageId(e.target.value)}
          aria-label="Filter by village"
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] px-3 py-2"
        >
          <option value="">All Villages</option>
          {villages.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter by category"
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] px-3 py-2"
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c === 'ALL' ? 'All Categories' : c}
            </option>
          ))}
        </select>
        <Button variant="secondary" size="sm" onClick={loadAnalytics}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {/* A. 6 Overview KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <KpiCard title="Total Complaints" value={overview.total_complaints ?? 0} subtitle="Filtered dataset" icon={Layers} accent="navy" />
        <KpiCard title="Resolution Rate" value={`${overview.resolution_rate_pct ?? 0}%`} subtitle={`${overview.resolved_complaints ?? 0} disposed`} icon={CheckCircle2} accent="teal" />
        <KpiCard
          title="Avg Resolution Time"
          value={overview.avg_resolution_hours != null ? `${overview.avg_resolution_hours}h` : '—'}
          subtitle="Submission to ATR"
          icon={Clock}
          accent="cyan"
        />
        <KpiCard title="Pending Complaints" value={overview.pending_complaints ?? 0} subtitle="Non-terminal open" icon={AlertTriangle} accent="amber" />
        <KpiCard title="Overdue Complaints" value={overview.overdue_complaints ?? 0} subtitle="Past expected SLA" icon={Flame} accent="rose" />
        <KpiCard
          title="Satisfaction Score"
          value={overview.citizen_satisfaction_score != null ? `${overview.citizen_satisfaction_score} / 5` : '—'}
          subtitle={`${satisfaction.total_responses ?? 0} citizen ratings`}
          icon={Star}
          accent="violet"
        />
      </div>

      {/* B & C: Time Trends (Daily/Weekly/Monthly/Yearly) + Department Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-6">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle>Time-Based Grievance &amp; Resolution Trends</CardTitle>
              <CardDescription>Intake vs closed count aggregated by period</CardDescription>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-900 p-1 text-[11px] font-bold">
              {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGranularity(g)}
                  className={`px-2.5 py-1 rounded-lg capitalize cursor-pointer ${
                    granularity === g
                      ? 'bg-[#4338CA] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="h-72">
            {trendSeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                No records inside current filter window.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendSeries} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.16)" />
                  <XAxis dataKey="label" tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#171B3A', borderColor: '#22B8CF', borderRadius: 12, color: '#F8FAFC', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="received" name="Received" stroke="#6C5CE7" fill="#6C5CE7" fillOpacity={0.22} strokeWidth={2.4} />
                  <Area type="monotone" dataKey="resolved" name="Resolved" stroke="#12B886" fill="#12B886" fillOpacity={0.22} strokeWidth={2.4} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#22B8CF]" /> Department Performance Comparison
            </CardTitle>
            <CardDescription>Received, resolved, pending, overdue &amp; average resolution time</CardDescription>
          </CardHeader>
          <CardContent className="h-72 overflow-y-auto">
            {deptData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                No department records in window.
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-500 uppercase">
                    <th className="py-2 pr-2">Department</th>
                    <th className="py-2 px-2">Rec</th>
                    <th className="py-2 px-2">Res</th>
                    <th className="py-2 px-2">Pend</th>
                    <th className="py-2 px-2">Overdue</th>
                    <th className="py-2 px-2">Avg Hrs</th>
                    <th className="py-2 pl-2 text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {deptData.map((d) => (
                    <tr key={d.department_name}>
                      <td className="py-2.5 pr-2 font-bold">{d.department_name}</td>
                      <td className="py-2.5 px-2">{d.received}</td>
                      <td className="py-2.5 px-2 text-teal-600 dark:text-teal-300 font-bold">{d.resolved}</td>
                      <td className="py-2.5 px-2 text-amber-600 dark:text-amber-300 font-bold">{d.pending}</td>
                      <td className="py-2.5 px-2 text-rose-600 dark:text-rose-300 font-bold">{d.overdue}</td>
                      <td className="py-2.5 px-2 font-mono">{d.avg_resolution_hours != null ? `${d.avg_resolution_hours}h` : '—'}</td>
                      <td className="py-2.5 pl-2 text-right font-black">{d.resolution_rate_pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>

      {/* D. Pending Age Analysis (0-30, 31-60, 61-90, >90) with Live Drill-Down */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-500" />
            Pending Age Analysis &amp; Complaint Drill-Down
          </CardTitle>
          <CardDescription>Select any aging bucket to inspect the underlying open complaints</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {[
              { id: '0_30', label: '0–30 Days', count: ageSummary.bucket_0_30_days ?? 0, tone: 'border-teal-300 bg-teal-50/60 dark:bg-teal-500/10' },
              { id: '31_60', label: '31–60 Days', count: ageSummary.bucket_31_60_days ?? 0, tone: 'border-amber-300 bg-amber-50/60 dark:bg-amber-500/10' },
              { id: '61_90', label: '61–90 Days', count: ageSummary.bucket_61_90_days ?? 0, tone: 'border-orange-300 bg-orange-50/60 dark:bg-orange-500/10' },
              { id: 'gt_90', label: 'More than 90 Days', count: ageSummary.bucket_gt_90_days ?? 0, tone: 'border-rose-300 bg-rose-50/60 dark:bg-rose-500/10' },
            ].map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedAgeBucket(b.id as any)}
                className={`p-4 rounded-2xl border text-left transition cursor-pointer ${b.tone} ${
                  selectedAgeBucket === b.id ? 'ring-2 ring-[#4338CA] dark:ring-[#22B8CF]' : ''
                }`}
              >
                <div className="font-bold text-slate-700 dark:text-slate-200">{b.label}</div>
                <div className="text-2xl font-black mt-1">{b.count}</div>
                <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">Click to drill down</div>
              </button>
            ))}
          </div>

          {ageDrilldownItems.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-500">
              No pending complaints in the selected aging category.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {ageDrilldownItems.map((item: any) => (
                <Link
                  key={item.id}
                  to={`/admin/complaints/${item.id}`}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200 dark:border-slate-700 hover:border-[#22B8CF] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-extrabold text-[#4338CA] dark:text-[#22B8CF]">{item.complaint_number}</span>
                    <div className="font-bold truncate mt-0.5">{item.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {item.department_name} · {item.category}
                    </div>
                  </div>
                  <Badge variant={item.is_overdue ? 'contradicted' : 'warning'}>{item.age_days}d</Badge>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* E & F: Village-Wise Analytics + Citizen Satisfaction */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <MapPin className="w-4 h-4 text-[#22B8CF]" /> Village-Wise Distribution &amp; Categories
            </CardTitle>
            <CardDescription>Resolution performance and category mix per village/ward</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 max-h-80 overflow-y-auto text-xs">
            {villagesReport.length === 0 ? (
              <p className="text-slate-500 py-8 text-center">No village breakdown in filter scope.</p>
            ) : (
              villagesReport.map((v: any) => (
                <div key={v.village} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex justify-between font-bold">
                    <span>{v.village}</span>
                    <span className="text-[#12B886]">{v.resolution_rate_pct}% resolved ({v.resolved}/{v.total})</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(v.categories || []).map((c: any) => (
                      <span key={c.category} className="px-2 py-0.5 rounded-md bg-white dark:bg-[#171B3A] border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold">
                        {c.category}: {c.count}
                      </span>
                    ))}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Star className="w-4 h-4 text-amber-500" /> Citizen Satisfaction &amp; Officer Performance
            </CardTitle>
            <CardDescription>
              Positive: {satisfaction.positive_pct != null ? `${satisfaction.positive_pct}%` : '—'} · Negative: {satisfaction.negative_pct != null ? `${satisfaction.negative_pct}%` : '—'}
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {(satisfaction.by_department || []).length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={satisfaction.by_department} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.16)" />
                  <XAxis dataKey="department_name" tick={{ fill: '#94A3B8', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 5]} tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#171B3A', borderColor: '#6C5CE7', borderRadius: 12, color: '#F8FAFC', fontSize: 12 }} />
                  <Bar dataKey="avg_rating" name="Avg Rating (1–5)" fill="#6C5CE7" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-6">
                <Users className="w-7 h-7 text-slate-400 mb-2" />
                <p className="font-bold">No Citizen Feedback Ratings Recorded Yet</p>
                <p className="mt-1">Ratings submitted after complaint resolution populate department satisfaction charts automatically.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* G. Connected AI Verification & Research Performance */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#6C5CE7]" />
              AI Verification &amp; Hallucination Detection Analytics
            </CardTitle>
            <CardDescription>
              Authoritative verification metrics connected to AI NLI traces and Research runs (only verified outputs counted)
            </CardDescription>
          </div>
          <Link to="/research" className="text-xs font-bold text-[#22B8CF] hover:underline">
            Open Research Lab →
          </Link>
        </CardHeader>
        <CardContent className="pt-5">
          {!aiPerf.has_evaluation_data ? (
            <div className="p-8 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-500">
              <ShieldCheck className="w-7 h-7 mx-auto text-slate-400 mb-2" />
              No verified AI evaluation metrics recorded yet. Submit AI queries or execute a Research Benchmark run to populate Precision, Recall, F1, and Faithfulness.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-500 dark:text-slate-400 block">AI Queries</span>
                  <span className="text-xl font-black">{aiPerf.total_queries ?? 0}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-teal-50/70 dark:bg-teal-500/10 border border-teal-200 dark:border-teal-500/30">
                  <span className="text-teal-700 dark:text-teal-300 font-semibold block">Verified Responses</span>
                  <span className="text-xl font-black text-teal-700 dark:text-teal-300">{aiPerf.verified_responses ?? 0}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-rose-50/70 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30">
                  <span className="text-rose-700 dark:text-rose-300 font-semibold block">Contradicted Claims</span>
                  <span className="text-xl font-black text-rose-700 dark:text-rose-300">{aiPerf.contradicted_claims ?? 0}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30">
                  <span className="text-amber-700 dark:text-amber-300 font-semibold block">Neutral / Insufficient</span>
                  <span className="text-xl font-black text-amber-700 dark:text-amber-300">{aiPerf.neutral_insufficient_claims ?? 0}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-500 dark:text-slate-400 block">Abstention Acc</span>
                  <span className="text-xl font-black">{aiPerf.abstention_accuracy != null ? `${aiPerf.abstention_accuracy}%` : '—'}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-500 dark:text-slate-400 block">Avg Response</span>
                  <span className="text-xl font-black">{aiPerf.avg_response_time_sec != null ? `${aiPerf.avg_response_time_sec}s` : '—'}</span>
                </div>
              </div>

              {(aiPerf.precision != null || aiPerf.recall != null || aiPerf.f1_score != null || aiPerf.faithfulness != null) && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs pt-2">
                  {[
                    { label: 'Detection Precision', val: aiPerf.precision, color: 'violet' as const },
                    { label: 'Detection Recall', val: aiPerf.recall, color: 'cyan' as const },
                    { label: 'Macro F1 Score', val: aiPerf.f1_score, color: 'teal' as const },
                    { label: 'Faithfulness', val: aiPerf.faithfulness, color: 'teal' as const },
                  ].map((m) => (
                    <div key={m.label} className="space-y-1.5">
                      <div className="flex justify-between font-bold">
                        <span>{m.label}</span>
                        <span>{m.val != null ? `${m.val}%` : '—'}</span>
                      </div>
                      <Progress value={m.val ?? 0} color={m.color} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Officer Performance Summary Strip */}
      {officerData?.officers?.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <BarChart3 className="w-4 h-4 text-[#4338CA]" /> Officer Resolution Leaderboard
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 text-[11px] uppercase">
                  <th className="py-2 pr-3">Officer</th>
                  <th className="py-2 px-2">Department</th>
                  <th className="py-2 px-2">Assigned</th>
                  <th className="py-2 px-2">Resolved</th>
                  <th className="py-2 px-2">Pending</th>
                  <th className="py-2 px-2">Overdue</th>
                  <th className="py-2 px-2">Avg Hrs</th>
                  <th className="py-2 pl-2 text-right">Citizen Rating</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {officerData.officers.map((o: any) => (
                  <tr key={o.officer_id}>
                    <td className="py-2.5 pr-3 font-bold">{o.officer_name}</td>
                    <td className="py-2.5 px-2 text-slate-500">{o.department_name || 'General'}</td>
                    <td className="py-2.5 px-2 font-bold">{o.assigned_count}</td>
                    <td className="py-2.5 px-2 text-teal-600 font-bold">{o.resolved_count}</td>
                    <td className="py-2.5 px-2">{o.pending_count}</td>
                    <td className="py-2.5 px-2 text-rose-600 font-bold">{o.overdue_count}</td>
                    <td className="py-2.5 px-2 font-mono">{o.avg_resolution_hours != null ? `${o.avg_resolution_hours}h` : '—'}</td>
                    <td className="py-2.5 pl-2 text-right font-bold">{o.avg_citizen_rating != null ? `${o.avg_citizen_rating} ★` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default ReportsAnalyticsPage;
