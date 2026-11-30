import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  adminService,
  AdminStatistics,
  VerificationOverviewStats,
  InteractionListItem,
  InteractionDetail,
  CitizenFeedbackItem,
  FeedbackStats,
  AuditEventItem,
  AIRequestAuditItem,
  ModelConfigItem,
  ActiveConfigBundle,
  KBStats,
} from '../../services/adminService';
import VerificationCenterWorkspace from '../../components/ai/VerificationCenterWorkspace';
import { KpiCard, Card, CardHeader, CardTitle, CardDescription, CardContent, Badge } from '../../components/ui';
import {
  Bot,
  ShieldCheck,
  AlertTriangle,
  HelpCircle,
  Activity,
  Clock,
  RefreshCw,
  Search,
  CheckCircle2,
  XCircle,
  Database,
  Eye,
  X,
  Layers,
  MessageSquareWarning,
  Cpu,
} from 'lucide-react';
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';

export type BenchmarkConfigType = 'standalone' | 'rag' | 'nli';
export type MonitoringSubsection =
  | 'overview'
  | 'verification'
  | 'retrieval'
  | 'latency'
  | 'feedback'
  | 'audit'
  | 'models';

interface AuditItem {
  id: string;
  interactionId?: number;
  configKey?: BenchmarkConfigType;
  category: string;
  question: string;
  evidence: string;
  rawCandidate: string;
  contradictedClaimSnippet?: string;
  nliScore: number | string;
  verdict: 'Supported' | 'Contradicted' | 'Abstained';
  finalAction: 'Delivered As-Is' | 'Auto-Corrected' | 'Withheld / Abstained';
  correctedResponse?: string;
}

const CATEGORIES: Array<string> = [
  'All',
  'Water Supply',
  'Sanitation',
  'Roads & Works',
  'Electricity',
  'Govt Schemes',
];

const VALID_TABS: MonitoringSubsection[] = [
  'overview',
  'verification',
  'retrieval',
  'latency',
  'feedback',
  'audit',
  'models',
];

const normalizePct = (val?: number | null) => {
  if (val == null || Number.isNaN(Number(val))) return 0;
  const n = Number(val);
  return n <= 1 ? Math.round(n * 1000) / 10 : Math.round(n * 10) / 10;
};

const normalizeNliDecimal = (val?: number | null) => {
  if (val == null || Number.isNaN(Number(val))) return 'N/A';
  const n = Number(val);
  return n > 1 ? Number((n / 100).toFixed(2)) : Number(n.toFixed(2));
};

export const AIMonitoringPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as MonitoringSubsection | null;

  const [stats, setStats] = useState<AdminStatistics | null>(null);
  const [verifOverview, setVerifOverview] = useState<VerificationOverviewStats | null>(null);
  const [interactions, setInteractions] = useState<InteractionListItem[]>([]);
  const [feedbackList, setFeedbackList] = useState<CitizenFeedbackItem[]>([]);
  const [feedbackStats, setFeedbackStats] = useState<FeedbackStats | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEventItem[]>([]);
  const [aiRequestAudits, setAiRequestAudits] = useState<AIRequestAuditItem[]>([]);
  const [models, setModels] = useState<ModelConfigItem[]>([]);
  const [activeBundle, setActiveBundle] = useState<ActiveConfigBundle | null>(null);
  const [kbStats, setKbStats] = useState<KBStats | null>(null);
  const [mongoStatus, setMongoStatus] = useState<any>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [activeSubsection, setActiveSubsection] = useState<MonitoringSubsection>(
    tabParam && VALID_TABS.includes(tabParam) ? tabParam : 'overview'
  );
  const [benchmarkConfig, setBenchmarkConfig] = useState<BenchmarkConfigType>('nli');

  const [searchQuery, setSearchQuery] = useState('');
  const [filterVerdict, setFilterVerdict] = useState<'All' | 'Supported' | 'Contradicted' | 'Abstained'>('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | AuditItem['category']>('All');

  const [selectedAuditItem, setSelectedAuditItem] = useState<AuditItem | null>(null);
  const [selectedInteraction, setSelectedInteraction] = useState<InteractionDetail | null>(null);
  const [loadingInteraction, setLoadingInteraction] = useState(false);

  const auditSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (tabParam && VALID_TABS.includes(tabParam)) {
      setActiveSubsection(tabParam);
    }
  }, [tabParam]);

  const selectSubsection = (next: MonitoringSubsection) => {
    setActiveSubsection(next);
    setSearchParams(next === 'overview' ? {} : { tab: next });
  };

  const fetchTelemetry = async () => {
    setRefreshing(true);
    try {
      const results = await Promise.allSettled([
        adminService.getStatistics(),
        adminService.getVerificationOverview(),
        adminService.listInteractions({ page: 1, page_size: 25 }),
        adminService.listAdminFeedback({ page: 1, page_size: 10 }),
        adminService.getFeedbackStats(),
        adminService.listAuditEvents({ page: 1, page_size: 10 }),
        adminService.listAIRequestAudits({ page: 1, page_size: 10 }),
        adminService.listModels(),
        adminService.getActiveConfigBundle(),
        adminService.getKBStats(),
        adminService.getMongoDBStatus(),
      ]);

      if (results[0].status === 'fulfilled') setStats(results[0].value);
      if (results[1].status === 'fulfilled') setVerifOverview(results[1].value);
      if (results[2].status === 'fulfilled') {
        const list = results[2].value.items || [];
        setInteractions(list);
        if (list.length > 0 && !selectedInteraction) {
          openInteractionDetail(list[0].id);
        }
      }
      if (results[3].status === 'fulfilled') setFeedbackList(results[3].value.items || []);
      if (results[4].status === 'fulfilled') setFeedbackStats(results[4].value);
      if (results[5].status === 'fulfilled') setAuditEvents(results[5].value.items || []);
      if (results[6].status === 'fulfilled') setAiRequestAudits(results[6].value.items || []);
      if (results[7].status === 'fulfilled') setModels(results[7].value || []);
      if (results[8].status === 'fulfilled') setActiveBundle(results[8].value);
      if (results[9].status === 'fulfilled') setKbStats(results[9].value);
      if (results[10].status === 'fulfilled') setMongoStatus(results[10].value);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchTelemetry();
  }, []);

  const jumpToAuditFilter = (
    verdict: 'All' | 'Supported' | 'Contradicted' | 'Abstained',
    cat: 'All' | AuditItem['category'] = categoryFilter
  ) => {
    selectSubsection('overview');
    setFilterVerdict(verdict);
    setCategoryFilter(cat);
    setTimeout(() => {
      auditSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const openInteractionDetail = async (id: number) => {
    setLoadingInteraction(true);
    try {
      const detail = await adminService.getInteractionDetail(id);
      setSelectedInteraction(detail);
    } catch {
      // ignore offline
    } finally {
      setLoadingInteraction(false);
    }
  };

  const liveAuditLogs = useMemo<AuditItem[]>(() => {
    const items: AuditItem[] = [];
    if (interactions && interactions.length > 0) {
      for (const inter of interactions) {
        const dec = String(inter.decision || '').toUpperCase();
        const verdict: AuditItem['verdict'] =
          dec === 'CORRECT' || dec === 'CONTRADICTED'
            ? 'Contradicted'
            : dec === 'ABSTAIN' || dec === 'INSUFFICIENT_EVIDENCE'
              ? 'Abstained'
              : 'Supported';
        const finalAction: AuditItem['finalAction'] =
          verdict === 'Contradicted'
            ? 'Auto-Corrected'
            : verdict === 'Abstained'
              ? 'Withheld / Abstained'
              : 'Delivered As-Is';
        const cfgRaw = String(inter.configuration || '').toLowerCase();
        const configKey: BenchmarkConfigType = cfgRaw.includes('standalone')
          ? 'standalone'
          : cfgRaw === 'rag_llm' || cfgRaw === 'rag'
            ? 'rag'
            : 'nli';
        items.push({
          id: `QRY-${inter.id}`,
          interactionId: inter.id,
          configKey,
          category: 'AI Verification',
          question: inter.question,
          evidence: `Claims: ${inter.supported_count || 0} entailment, ${inter.contradicted_count || 0} contradiction, ${inter.insufficient_count || 0} neutral (${inter.claim_count || 0} total)`,
          rawCandidate: inter.final_answer,
          nliScore: normalizeNliDecimal(inter.confidence),
          verdict,
          finalAction,
        });
      }
    } else if (aiRequestAudits && aiRequestAudits.length > 0) {
      for (const a of aiRequestAudits) {
        const dec = String(a.final_decision || '').toUpperCase();
        const verdict: AuditItem['verdict'] =
          dec === 'CORRECT' || dec === 'CONTRADICTED'
            ? 'Contradicted'
            : dec === 'ABSTAIN' || dec === 'INSUFFICIENT_EVIDENCE'
              ? 'Abstained'
              : 'Supported';
        items.push({
          id: a.trace_id || `AUD-${a.id}`,
          configKey: 'nli',
          category: a.model_name || 'AI Pipeline',
          question: `Trace #${a.query_id} (${a.trace_id || a.id})`,
          evidence: `Claims: ${a.supported_claims || 0} entailment, ${a.contradicted_claims || 0} contradiction, ${a.insufficient_claims || 0} neutral`,
          rawCandidate: `Decision: ${a.final_decision || 'UNKNOWN'}${a.abstention_reason ? ` — ${a.abstention_reason}` : ''}`,
          nliScore: a.total_claims ? `${a.supported_claims || 0}/${a.total_claims}` : 'N/A',
          verdict,
          finalAction:
            verdict === 'Contradicted'
              ? 'Auto-Corrected'
              : verdict === 'Abstained'
                ? 'Withheld / Abstained'
                : 'Delivered As-Is',
        });
      }
    }
    return items;
  }, [interactions, aiRequestAudits]);

  const configMetrics = useMemo(() => {
    const badge =
      benchmarkConfig === 'standalone'
        ? 'Baseline Configuration'
        : benchmarkConfig === 'rag'
          ? 'Dense Retrieval Only'
          : 'Full Research Architecture';

    const scopedLogs = benchmarkConfig === 'nli'
      ? liveAuditLogs
      : liveAuditLogs.filter((l) => l.configKey === benchmarkConfig);

    const apiStats = stats?.ai_statistics;
    const totalFromApi = benchmarkConfig === 'nli'
      ? (verifOverview?.total_interactions ?? apiStats?.total_ai_questions ?? scopedLogs.length)
      : scopedLogs.length;

    const supportedCount = benchmarkConfig === 'nli' && verifOverview?.decision_distribution
      ? verifOverview.decision_distribution.SHOW
      : scopedLogs.filter((l) => l.verdict === 'Supported').length;
    const contradictedCount = benchmarkConfig === 'nli' && verifOverview?.decision_distribution
      ? verifOverview.decision_distribution.CORRECT
      : scopedLogs.filter((l) => l.verdict === 'Contradicted').length;
    const abstainCount = benchmarkConfig === 'nli' && verifOverview?.decision_distribution
      ? verifOverview.decision_distribution.ABSTAIN
      : scopedLogs.filter((l) => l.verdict === 'Abstained').length;

    const totalQueries = Math.max(totalFromApi, supportedCount + contradictedCount + abstainCount);
    const pct = (n: number) => (totalQueries > 0 ? Math.round((n / totalQueries) * 1000) / 10 : 0);

    const supportedPct = totalQueries > 0 ? pct(supportedCount) : 0;
    const contradictedPct = totalQueries > 0 ? pct(contradictedCount) : 0;
    const abstainPct = totalQueries > 0 ? pct(abstainCount) : 0;

    const avgLatency = benchmarkConfig === 'nli'
      ? (verifOverview?.avg_latency ?? apiStats?.average_response_time ?? 0)
      : 0;
    const indexedDocs = kbStats?.total_documents ?? stats?.summary?.total_documents ?? 0;

    const domainCounts: Record<string, { category: string; faithful: number; contradicted: number; abstained: number }> = {};
    for (const item of scopedLogs) {
      const cat = item.category || 'General';
      if (!domainCounts[cat]) domainCounts[cat] = { category: cat, faithful: 0, contradicted: 0, abstained: 0 };
      if (item.verdict === 'Supported') domainCounts[cat].faithful += 1;
      else if (item.verdict === 'Contradicted') domainCounts[cat].contradicted += 1;
      else domainCounts[cat].abstained += 1;
    }

    const avgConfPct = normalizePct(verifOverview?.avg_confidence ?? apiStats?.average_confidence ?? 0);

    return {
      badge,
      totalQueries,
      supportedPct,
      supportedCount,
      contradictedPct,
      contradictedCount,
      abstainPct,
      abstainCount,
      recallRate: indexedDocs > 0 ? `${Math.min(100, avgConfPct)}%` : '0.0%',
      latency: `${Number(avgLatency || 0).toFixed(2)}s`,
      safetyBanner: {
        title: totalQueries > 0 ? 'Live Verification Guardrail:' : 'Clean Telemetry State:',
        description:
          totalQueries > 0
            ? `${supportedPct}% supported, ${contradictedPct}% intercepted/corrected, ${abstainPct}% safely abstained across ${totalQueries} real AI queries.`
            : 'No AI queries logged yet. Queries from Citizens or Admin will appear here in real time.',
        theme: (contradictedCount > 0 && benchmarkConfig !== 'nli' ? 'red' : totalQueries > 0 ? 'emerald' : 'amber') as 'emerald' | 'amber' | 'red',
      },
      pieData: totalQueries > 0
        ? [
            { name: 'Supported (Entailment)', verdictKey: 'Supported' as const, value: supportedPct, count: supportedCount, color: '#14B8A6' },
            { name: 'Contradiction Corrected', verdictKey: 'Contradicted' as const, value: contradictedPct, count: contradictedCount, color: '#F43F5E' },
            { name: 'Safe Abstentions (Neutral)', verdictKey: 'Abstained' as const, value: abstainPct, count: abstainCount, color: '#7C3AED' },
          ]
        : [
            { name: 'No Queries Recorded', verdictKey: 'Supported' as const, value: 100, count: 0, color: '#334155' },
          ],
      barData: Object.values(domainCounts),
    };
  }, [benchmarkConfig, liveAuditLogs, stats, verifOverview, kbStats]);

  const filteredAuditLog = useMemo(() => {
    return liveAuditLogs.filter((item) => {
      const matchesVerdict = filterVerdict === 'All' || item.verdict === filterVerdict;
      const matchesCat = categoryFilter === 'All' || item.category === categoryFilter;
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        item.id.toLowerCase().includes(q) ||
        item.question.toLowerCase().includes(q) ||
        item.evidence.toLowerCase().includes(q) ||
        item.rawCandidate.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return matchesVerdict && matchesCat && matchesSearch;
    });
  }, [liveAuditLogs, filterVerdict, categoryFilter, searchQuery]);

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-400 text-sm animate-pulse max-w-6xl mx-auto flex flex-col items-center justify-center gap-3">
        <Activity className="w-7 h-7 animate-spin text-cyan-500" />
        <span>Connecting to NLI telemetry and hallucination audit stream...</span>
      </div>
    );
  }

  const SUBSECTION_TABS: Array<{ id: MonitoringSubsection; label: string; badge?: string | number; Icon: React.ElementType }> = [
    { id: 'overview', label: 'Telemetry & Claims', badge: liveAuditLogs.length, Icon: Activity },
    { id: 'verification', label: 'Verification Center (7-Q)', badge: verifOverview?.total_interactions ?? interactions.length, Icon: ShieldCheck },
    { id: 'retrieval', label: 'Vector & KB Index', badge: kbStats?.total_documents ?? stats?.summary?.total_documents ?? 0, Icon: Database },
    { id: 'latency', label: 'Latency & Pipeline Trace', badge: configMetrics.latency, Icon: Clock },
    { id: 'feedback', label: 'Feedback & Error Review', badge: feedbackStats?.total_feedback ?? feedbackList.length, Icon: MessageSquareWarning },
    { id: 'audit', label: 'Audit Logs & MongoDB', badge: auditEvents.length, Icon: Layers },
    { id: 'models', label: 'Model & RAG Registry', badge: models.length, Icon: Cpu },
  ];

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto">
      {/* ─── Deep Navy Header Banner with 3-Configuration Benchmark Switcher ───── */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="navy-command-surface rounded-3xl p-6 sm:p-8 relative overflow-hidden"
      >
        <div aria-hidden="true" className="absolute inset-0 bg-navy-grid opacity-50 pointer-events-none" />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="cyan">
                <Activity className="w-3.5 h-3.5" /> NLI Hallucination Telemetry
              </Badge>
              <Badge variant="violet">{configMetrics.badge}</Badge>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              AI Pipeline Verification Center
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              Real-time inference audit metrics tracking atomic claim extraction, Qdrant dense retrieval recall, DeBERTa-v3 NLI verification, and selective abstention gates.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 shrink-0">
            <div className="inline-flex p-1 bg-slate-950/60 rounded-xl border border-white/10 text-xs font-semibold backdrop-blur-md">
              <button
                type="button"
                id="benchmark-tab-standalone"
                onClick={() => setBenchmarkConfig('standalone')}
                className={`px-3 py-2 rounded-lg transition cursor-pointer ${
                  benchmarkConfig === 'standalone'
                    ? 'bg-white/15 text-white shadow-xs font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Standalone LLM
              </button>
              <button
                type="button"
                id="benchmark-tab-rag"
                onClick={() => setBenchmarkConfig('rag')}
                className={`px-3 py-2 rounded-lg transition cursor-pointer ${
                  benchmarkConfig === 'rag'
                    ? 'bg-white/15 text-white shadow-xs font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                LLM + RAG
              </button>
              <button
                type="button"
                id="benchmark-tab-nli"
                onClick={() => setBenchmarkConfig('nli')}
                className={`px-3 py-2 rounded-lg transition flex items-center gap-1.5 cursor-pointer ${
                  benchmarkConfig === 'nli'
                    ? 'bg-gradient-to-r from-cyan-500 to-teal-500 text-slate-950 shadow-sm font-extrabold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${benchmarkConfig === 'nli' ? 'bg-slate-950 animate-pulse' : 'bg-slate-500'}`} />
                RAG + NLI (Active)
              </button>
            </div>

            <button
              type="button"
              id="refresh-telemetry-btn"
              onClick={fetchTelemetry}
              disabled={refreshing}
              className="px-3.5 py-2.5 rounded-xl border border-white/15 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-cyan-300' : 'text-cyan-300'}`} />
              Refresh
            </button>
          </div>
        </div>
      </motion.section>

      {/* ─── Subsection Navigation Strip ─────────────────── */}
      <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-slate-800 p-2 shadow-xs flex flex-wrap items-center gap-1.5">
        {SUBSECTION_TABS.map(({ id, label, badge, Icon }) => {
          const active = activeSubsection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => selectSubsection(id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-[#1E3A8A] via-indigo-600 to-violet-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-cyan-300' : 'text-slate-400'}`} />
              <span>{label}</span>
              {badge !== undefined && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ─── 6 Interactive KPI Cards ──────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <KpiCard
          title="Total AI Queries"
          subtitle="Active benchmark"
          value={configMetrics.totalQueries}
          icon={Bot}
          accent="navy"
          onClick={() => jumpToAuditFilter('All', 'All')}
          active={activeSubsection === 'overview' && filterVerdict === 'All'}
        />
        <KpiCard
          title="Supported (Entailment)"
          subtitle={`${configMetrics.supportedCount} queries`}
          value={`${configMetrics.supportedPct}%`}
          icon={ShieldCheck}
          accent="teal"
          onClick={() => jumpToAuditFilter('Supported')}
          active={activeSubsection === 'overview' && filterVerdict === 'Supported'}
        />
        <KpiCard
          title={benchmarkConfig === 'nli' ? 'Corrected Claims' : 'Contradicted'}
          subtitle={`${configMetrics.contradictedCount} queries`}
          value={`${configMetrics.contradictedPct}%`}
          icon={AlertTriangle}
          accent="rose"
          onClick={() => jumpToAuditFilter('Contradicted')}
          active={activeSubsection === 'overview' && filterVerdict === 'Contradicted'}
        />
        <KpiCard
          title="Safe Abstentions"
          subtitle={`${configMetrics.abstainCount} queries`}
          value={`${configMetrics.abstainPct}%`}
          icon={HelpCircle}
          accent="violet"
          onClick={() => jumpToAuditFilter('Abstained')}
          active={activeSubsection === 'overview' && filterVerdict === 'Abstained'}
        />
        <KpiCard
          title="Grounding Recall"
          subtitle="KB & Vector Index"
          value={configMetrics.recallRate}
          icon={Database}
          accent="cyan"
          onClick={() => selectSubsection('retrieval')}
          active={activeSubsection === 'retrieval'}
        />
        <KpiCard
          title="Avg E2E Latency"
          subtitle="Stage breakdown"
          value={configMetrics.latency}
          icon={Clock}
          accent="amber"
          onClick={() => selectSubsection('latency')}
          active={activeSubsection === 'latency'}
        />
      </div>

      {/* ============================================================ */}
      {/*  SUBSECTION 1: OVERVIEW (CHARTS + CLAIM AUDIT LOG)           */}
      {/* ============================================================ */}
      {activeSubsection === 'overview' && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-5">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Verification Outcome Ratio</CardTitle>
                  <CardDescription>Click any slice or legend row to filter claims</CardDescription>
                </div>
                <button
                  type="button"
                  onClick={() => jumpToAuditFilter('All')}
                  className="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {configMetrics.totalQueries} Total
                </button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="h-60 relative">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={configMetrics.pieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={64}
                        outerRadius={92}
                        paddingAngle={3}
                        dataKey="value"
                        className="cursor-pointer"
                        onClick={(entry: any) => {
                          if (entry?.verdictKey) jumpToAuditFilter(entry.verdictKey);
                        }}
                      >
                        {configMetrics.pieData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0B132B',
                          borderColor: 'rgba(6, 182, 212, 0.35)',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: '#F8FAFC',
                        }}
                        formatter={(val: any, name: any, item: any) => [
                          `${val}% (${item.payload.count} of ${configMetrics.totalQueries} queries)`,
                          name,
                        ]}
                      />
                    </PieChart>
                  </ResponsiveContainer>

                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-2xl font-black text-slate-900 dark:text-white">
                      {configMetrics.totalQueries}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Queries</span>
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {[
                    { key: 'Supported' as const, label: 'Supported (Entailment)', color: 'bg-teal-500', pct: configMetrics.supportedPct, cnt: configMetrics.supportedCount },
                    { key: 'Contradicted' as const, label: 'Contradiction Corrected', color: 'bg-rose-500', pct: configMetrics.contradictedPct, cnt: configMetrics.contradictedCount },
                    { key: 'Abstained' as const, label: 'Safe Abstentions (Neutral)', color: 'bg-violet-500', pct: configMetrics.abstainPct, cnt: configMetrics.abstainCount },
                  ].map((row) => (
                    <button
                      key={row.key}
                      type="button"
                      onClick={() => jumpToAuditFilter(row.key)}
                      className={`w-full flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                        filterVerdict === row.key
                          ? 'bg-cyan-50 dark:bg-cyan-500/15 ring-1 ring-cyan-400/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full ${row.color}`} />
                        <span className="font-medium text-slate-700 dark:text-slate-200">{row.label}</span>
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {row.pct}% <span className="font-normal text-slate-400">({row.cnt})</span>
                      </span>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Grievance Category Faithfulness</CardTitle>
                <CardDescription>Click any domain pill or legend bar to filter claim logs</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => jumpToAuditFilter(filterVerdict, cat)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                        categoryFilter === cat
                          ? 'bg-gradient-to-r from-[#1E3A8A] to-violet-600 text-white border-transparent'
                          : 'bg-slate-50 dark:bg-[#111C3D] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {cat === 'All' ? 'All Domains' : cat}
                    </button>
                  ))}
                </div>

                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={configMetrics.barData}
                      margin={{ top: 10, right: 10, left: -20, bottom: 20 }}
                      onClick={(state: any) => {
                        if (state?.activeLabel) {
                          jumpToAuditFilter(filterVerdict, state.activeLabel as AuditItem['category']);
                        }
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                      <XAxis dataKey="category" interval={0} tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} dy={6} />
                      <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0B132B',
                          borderColor: 'rgba(6, 182, 212, 0.35)',
                          borderRadius: '12px',
                          fontSize: '12px',
                          color: '#F8FAFC',
                        }}
                      />
                      <Bar dataKey="faithful" name="Entailment (Supported)" fill="#14B8A6" radius={[4, 4, 0, 0]} className="cursor-pointer" />
                      <Bar dataKey="contradicted" name="Contradiction" fill="#F43F5E" radius={[4, 4, 0, 0]} className="cursor-pointer" />
                      <Bar dataKey="abstained" name="Neutral / Abstained" fill="#7C3AED" radius={[4, 4, 0, 0]} className="cursor-pointer" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div
                  className={`p-4 rounded-xl border flex items-center justify-between text-xs ${
                    configMetrics.safetyBanner.theme === 'emerald'
                      ? 'bg-teal-50/80 dark:bg-teal-500/10 border-teal-200 dark:border-teal-500/30 text-teal-900 dark:text-teal-200'
                      : configMetrics.safetyBanner.theme === 'amber'
                        ? 'bg-amber-50/80 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200'
                        : 'bg-rose-50/80 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <div>
                      <span className="font-bold mr-1.5">{configMetrics.safetyBanner.title}</span>
                      <span>{configMetrics.safetyBanner.description}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectSubsection('verification')}
                    className="hidden sm:inline-block font-mono text-[11px] font-bold px-2.5 py-1 rounded bg-white/90 dark:bg-slate-900 text-slate-900 dark:text-cyan-300 border border-slate-200 dark:border-cyan-500/30 cursor-pointer shrink-0"
                  >
                    Open 7-Q Inspector →
                  </button>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card ref={auditSectionRef} className="overflow-hidden">
            <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <CardTitle>Recent Claim Verification Audit Log</CardTitle>
                  <Badge variant="cyan">{filteredAuditLog.length} Records</Badge>
                </div>
                <CardDescription>Click any row to inspect the retrieved evidence &amp; verification output</CardDescription>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    id="audit-search-input"
                    type="text"
                    placeholder="Search claims, queries, evidence..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500 w-52 sm:w-64"
                  />
                </div>

                <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold">
                  {[
                    { key: 'All' as const, id: 'filter-all-btn', label: `All (${configMetrics.totalQueries})` },
                    { key: 'Supported' as const, id: 'filter-supported-btn', label: `Supported (${configMetrics.supportedCount})` },
                    { key: 'Contradicted' as const, id: 'filter-contradicted-btn', label: `Contradicted (${configMetrics.contradictedCount})` },
                    { key: 'Abstained' as const, id: 'filter-abstained-btn', label: `Abstained (${configMetrics.abstainCount})` },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      id={tab.id}
                      type="button"
                      onClick={() => setFilterVerdict(tab.key)}
                      className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                        filterVerdict === tab.key
                          ? 'bg-gradient-to-r from-[#1E3A8A] to-violet-600 text-white font-bold'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>

            <CardContent className="pt-4">
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-[#111C3D] border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[11px]">
                      <th className="py-3 px-4 w-56">Query ID &amp; Question</th>
                      <th className="py-3 px-4 w-72">Claims Summary</th>
                      <th className="py-3 px-4 w-80">Candidate / Output</th>
                      <th className="py-3 px-4 w-44">NLI Label</th>
                      <th className="py-3 px-4 w-44">System Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredAuditLog.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-slate-500">
                          No claim records matching current filters.
                        </td>
                      </tr>
                    ) : (
                      filteredAuditLog.map((log) => (
                        <tr
                          key={log.id}
                          onClick={() => {
                            if (log.interactionId) {
                              openInteractionDetail(log.interactionId);
                              selectSubsection('verification');
                            } else {
                              setSelectedAuditItem(log);
                            }
                          }}
                          className="hover:bg-slate-50 dark:hover:bg-[#111C3D]/60 transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 px-4 align-top">
                            <span className="font-mono text-[11px] font-bold text-indigo-700 dark:text-cyan-300 bg-indigo-50 dark:bg-cyan-500/15 px-1.5 py-0.5 rounded">
                              {log.id}
                            </span>
                            <p className="font-semibold text-slate-900 dark:text-white leading-snug mt-1">
                              {log.question}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 align-top font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {log.evidence}
                          </td>
                          <td className="py-3.5 px-4 align-top text-slate-700 dark:text-slate-200 line-clamp-3">
                            {log.rawCandidate}
                          </td>
                          <td className="py-3.5 px-4 align-top">
                            {log.verdict === 'Supported' && (
                              <Badge variant="supported">
                                <CheckCircle2 className="w-3 h-3" /> Entailment ({log.nliScore})
                              </Badge>
                            )}
                            {log.verdict === 'Contradicted' && (
                              <Badge variant="contradicted">
                                <XCircle className="w-3 h-3" /> Contradiction ({log.nliScore})
                              </Badge>
                            )}
                            {log.verdict === 'Abstained' && (
                              <Badge variant="neutral">
                                <HelpCircle className="w-3 h-3" /> Neutral ({log.nliScore})
                              </Badge>
                            )}
                          </td>
                          <td className="py-3.5 px-4 align-top">
                            <div className="space-y-1">
                              <Badge variant={log.finalAction === 'Delivered As-Is' ? 'teal' : log.finalAction === 'Auto-Corrected' ? 'warning' : 'neutral'}>
                                {log.finalAction}
                              </Badge>
                              <p className="text-[10px] text-slate-400 flex items-center gap-1">
                                <Eye className="w-3 h-3" /> Open 7-Q view
                              </p>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Dynamic Summary Footer — strictly API-driven */}
              <div className="pt-3 flex flex-col sm:flex-row sm:items-center justify-between text-xs text-slate-500 dark:text-slate-400 gap-2">
                <span>
                  Displaying <strong>{filteredAuditLog.length}</strong> evaluated queries out of{' '}
                  <strong>{configMetrics.totalQueries} Total AI Queries</strong>
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setFilterVerdict('Supported')}
                    className="flex items-center gap-1.5 text-teal-700 dark:text-teal-300 font-semibold hover:underline cursor-pointer"
                  >
                    <span className="w-2 h-2 rounded-full bg-teal-500" /> {configMetrics.supportedCount} Supported ({configMetrics.supportedPct}%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterVerdict('Contradicted')}
                    className="flex items-center gap-1.5 text-rose-700 dark:text-rose-300 font-semibold hover:underline cursor-pointer"
                  >
                    <span className="w-2 h-2 rounded-full bg-rose-500" /> {configMetrics.contradictedCount} Contradicted ({configMetrics.contradictedPct}%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterVerdict('Abstained')}
                    className="flex items-center gap-1.5 text-violet-700 dark:text-violet-300 font-semibold hover:underline cursor-pointer"
                  >
                    <span className="w-2 h-2 rounded-full bg-violet-500" /> {configMetrics.abstainCount} Abstained ({configMetrics.abstainPct}%)
                  </button>
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {/* ============================================================ */}
      {/*  SUBSECTION 2: DEEP NAVY AI VERIFICATION CENTER              */}
      {/* ============================================================ */}
      {activeSubsection === 'verification' && (
        <VerificationCenterWorkspace
          verifOverview={verifOverview}
          interactions={interactions}
          selectedInteraction={selectedInteraction}
          loadingInteraction={loadingInteraction}
          onSelectInteraction={openInteractionDetail}
        />
      )}

      {/* ============================================================ */}
      {/*  SUBSECTION 3: VECTOR & KB INDEX                             */}
      {/* ============================================================ */}
      {activeSubsection === 'retrieval' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Qdrant Vector Retrieval &amp; Knowledge Base Health</CardTitle>
              <CardDescription>Live document index, published versions, and expiry tracking</CardDescription>
            </div>
            <Badge variant="teal">Confidence Recall: {configMetrics.recallRate}</Badge>
          </CardHeader>
          <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700">
              <span className="text-slate-500 dark:text-slate-400 font-semibold block">Total Documents</span>
              <span className="text-2xl font-extrabold text-slate-900 dark:text-white">
                {kbStats?.total_documents ?? stats?.summary?.total_documents ?? 0}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-teal-50 dark:bg-teal-500/15 border border-teal-200 dark:border-teal-500/30">
              <span className="text-teal-700 dark:text-teal-300 font-semibold block">Published Versions</span>
              <span className="text-2xl font-extrabold text-teal-900 dark:text-white">
                {kbStats?.published_versions ?? 0}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30">
              <span className="text-amber-700 dark:text-amber-300 font-semibold block">Pending / Expiring (30d)</span>
              <span className="text-2xl font-extrabold text-amber-900 dark:text-white">
                {kbStats?.pending_approval ?? 0} / {kbStats?.expiring_within_30_days ?? 0}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-cyan-50 dark:bg-cyan-500/15 border border-cyan-200 dark:border-cyan-500/30">
              <span className="text-cyan-700 dark:text-cyan-300 font-semibold block">Active Embedding Model</span>
              <span className="text-sm font-extrabold text-cyan-950 dark:text-white block mt-1">
                {activeBundle?.active_rag?.embedding_model || 'all-MiniLM-L6-v2 (384d)'}
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ============================================================ */}
      {/*  SUBSECTION 4: LATENCY & PIPELINE TRACE                      */}
      {/* ============================================================ */}
      {activeSubsection === 'latency' && (
        <Card>
          <CardHeader>
            <CardTitle>End-to-End Pipeline Stage Latency</CardTitle>
            <CardDescription>Breakdown across retrieval, synthesis, and DeBERTa-v3 NLI verification</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-teal-50 dark:bg-teal-500/15 border border-teal-200 dark:border-teal-500/30 space-y-1">
              <span className="font-bold text-teal-800 dark:text-teal-300">1. Hybrid Retrieval (SQL + Qdrant)</span>
              <div className="text-2xl font-black text-teal-950 dark:text-white">
                {benchmarkConfig === 'standalone' ? '0ms' : 'Vector + SQL'}
              </div>
              <p className="text-teal-700 dark:text-teal-200/80">Structured record lookup + 384-d cosine search</p>
            </div>
            <div className="p-4 rounded-xl bg-cyan-50 dark:bg-cyan-500/15 border border-cyan-200 dark:border-cyan-500/30 space-y-1">
              <span className="font-bold text-cyan-800 dark:text-cyan-300">2. Grounded Answer Synthesis</span>
              <div className="text-2xl font-black text-cyan-950 dark:text-white">{configMetrics.latency}</div>
              <p className="text-cyan-700 dark:text-cyan-200/80">Measured mean end-to-end response latency</p>
            </div>
            <div className="p-4 rounded-xl bg-violet-50 dark:bg-violet-500/15 border border-violet-200 dark:border-violet-500/30 space-y-1">
              <span className="font-bold text-violet-800 dark:text-violet-300">3. Cross-Encoder NLI Gate</span>
              <div className="text-2xl font-black text-violet-950 dark:text-white">
                {benchmarkConfig === 'nli' ? 'Active' : 'Disabled'}
              </div>
              <p className="text-violet-700 dark:text-violet-200/80">Claim entailment check, correction loop &amp; citations</p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ============================================================ */}
      {/*  SUBSECTION 5: FEEDBACK & ERROR REVIEW                       */}
      {/* ============================================================ */}
      {activeSubsection === 'feedback' && (
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle>AI Feedback &amp; Error Review Queue</CardTitle>
              <CardDescription>Citizen ratings and root-cause triage from live feedback submissions</CardDescription>
            </div>
            <Badge variant="warning">
              Resolution Rate: {feedbackStats?.resolution_rate ?? 0}% ({feedbackStats?.resolved_count ?? 0} resolved / {feedbackStats?.pending_count ?? 0} pending)
            </Badge>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#111C3D] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-bold uppercase text-[11px]">
                  <tr>
                    <th className="py-3 px-4">Feedback ID</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Citizen Notes</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {feedbackList.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-500">
                        No citizen feedback submissions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    feedbackList.map((fb) => (
                      <tr key={fb.id} className="hover:bg-slate-50 dark:hover:bg-[#111C3D]/60">
                        <td className="py-3 px-4 font-mono font-bold">#{fb.id} (Resp #{fb.response_id})</td>
                        <td className="py-3 px-4 font-semibold">{fb.feedback_type}</td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{fb.description || '—'}</td>
                        <td className="py-3 px-4">
                          <Badge variant="default">{fb.status}</Badge>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ============================================================ */}
      {/*  SUBSECTION 6: AUDIT LOGS & MONGODB STATUS                   */}
      {/* ============================================================ */}
      {activeSubsection === 'audit' && (
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle>Audit Logs, Request Traces &amp; MongoDB Status</CardTitle>
              <CardDescription>Live UUID traces and cloud MongoDB archival state</CardDescription>
            </div>
            <Badge variant={mongoStatus?.connected ? 'supported' : 'default'}>
              MongoDB: {mongoStatus?.connected ? `Connected (${mongoStatus.database})` : (mongoStatus?.error || 'Disabled')}
            </Badge>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
              <h4 className="font-bold">Recent Governance Events ({auditEvents.length})</h4>
              {auditEvents.length === 0 ? (
                <p className="text-slate-500">No SQL audit events logged yet.</p>
              ) : (
                auditEvents.slice(0, 6).map((ev) => (
                  <div key={ev.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#111C3D] border border-slate-100 dark:border-slate-800 flex justify-between gap-2">
                    <span className="font-semibold">{ev.action} · {ev.entity_type}</span>
                    <span className="font-mono text-[10px] text-slate-400">{ev.trace_id?.slice(0, 8)}</span>
                  </div>
                ))
              )}
            </div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
              <h4 className="font-bold">AI Request Pipeline Audits ({aiRequestAudits.length})</h4>
              {aiRequestAudits.length === 0 ? (
                <p className="text-slate-500">No AI request audits recorded yet.</p>
              ) : (
                aiRequestAudits.slice(0, 6).map((au) => (
                  <div key={au.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#111C3D] border border-slate-100 dark:border-slate-800 flex justify-between gap-2">
                    <span className="font-semibold">{au.model_name || 'Pipeline'} · {au.final_decision}</span>
                    <span className="font-mono text-[10px] text-slate-400">{au.response_time_ms}ms</span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* ============================================================ */}
      {/*  SUBSECTION 7: MODEL & RAG REGISTRY                          */}
      {/* ============================================================ */}
      {activeSubsection === 'models' && (
        <Card>
          <CardHeader>
            <CardTitle>Model &amp; RAG Configuration Registry</CardTitle>
            <CardDescription>Active models, retrieval parameters, and evaluation-gated promotions</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700 space-y-1">
              <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Active LLM Model</span>
              <div className="font-bold text-sm">{activeBundle?.active_model?.name || 'Gemini Flash (Default)'}</div>
              <p className="text-slate-500 dark:text-slate-400">{activeBundle?.active_model?.model_identifier || 'gemini-2.5-flash'}</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700 space-y-1">
              <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Active RAG Policy</span>
              <div className="font-bold text-sm">{activeBundle?.active_rag?.name || 'Hybrid Top-4 Verified'}</div>
              <p className="text-slate-500 dark:text-slate-400">
                top_k: {activeBundle?.active_rag?.top_k ?? 4} · threshold: {activeBundle?.active_rag?.similarity_threshold ?? 0.55}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700 space-y-1">
              <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Registered Models</span>
              <div className="font-bold text-sm">{models.length} Entries</div>
              <p className="text-slate-500 dark:text-slate-400">Gated by factual accuracy &ge; 80% &amp; hallucination &le; 10%</p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Fallback Drilldown Modal for Trace Audits without Interaction ID */}
      {selectedAuditItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-2xl bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-[#111C3D]">
              <div>
                <Badge variant="cyan">{selectedAuditItem.id} · {selectedAuditItem.category}</Badge>
                <h3 className="text-base font-bold mt-1">{selectedAuditItem.question}</h3>
              </div>
              <button
                type="button"
                aria-label="Close drilldown modal"
                onClick={() => setSelectedAuditItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#111C3D] border border-slate-200 dark:border-slate-800 space-y-1">
                <span className="font-bold block">1. Grounding Claims Breakdown</span>
                <p className="font-mono text-slate-600 dark:text-slate-300">{selectedAuditItem.evidence}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-cyan-50/60 dark:bg-cyan-500/10 border border-cyan-200 dark:border-cyan-500/30 space-y-1">
                <span className="font-bold block">2. Candidate / Answer Output</span>
                <p>{selectedAuditItem.rawCandidate}</p>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="font-semibold">
                  Verdict: <strong>{selectedAuditItem.verdict}</strong> · NLI Score: <strong>{selectedAuditItem.nliScore}</strong>
                </span>
                <Badge variant="default">{selectedAuditItem.finalAction}</Badge>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AIMonitoringPage;
