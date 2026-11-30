import React, { useState, useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import api from '../api/client';
import { adminService } from '../services/adminService';
import { useToast } from '../context/ToastContext';
import GrievanceFeedbackSection from '../components/admin/GrievanceFeedbackSection';
import OperationsAnalyticsPanel from '../components/admin/OperationsAnalyticsPanel';
import { KpiCard, Card, CardHeader, CardTitle, CardDescription, CardContent, Badge, Button, Progress } from '../components/ui';
import {
  Cpu,
  BarChart3,
  Play,
  ShieldCheck,
  FileText,
  Database,
  History,
  Download,
  Target,
  AlertTriangle,
  Clock,
  ExternalLink,
  Layers,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
  ResponsiveContainer,
} from 'recharts';

const ResearchDashboard = () => {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeResearchTab = searchParams.get('tab') || 'overview';
  const [metrics, setMetrics] = useState([]);
  const [benchmarks, setBenchmarks] = useState([]);
  const [ragConfigs, setRagConfigs] = useState([]);
  const [kbDocs, setKbDocs] = useState([]);
  const [selectedRunId, setSelectedRunId] = useState('');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [selectedCaseIdx, setSelectedCaseIdx] = useState(0);

  const fetchAllResearchData = async () => {
    setLoading(true);
    try {
      const [metricsRes, ragRes, docsRes] = await Promise.allSettled([
        api.get('/research/metrics'),
        adminService.listRAGConfigs().catch(() => []),
        api.get('/documents').catch(() => ({ data: [] })),
      ]);

      if (metricsRes.status === 'fulfilled' && Array.isArray(metricsRes.value?.data)) {
        const list = metricsRes.value.data;
        setMetrics(list);
        if (list.length > 0 && !selectedRunId) {
          setSelectedRunId(list[0].run_id);
        }
      }
      if (ragRes.status === 'fulfilled' && Array.isArray(ragRes.value)) {
        setRagConfigs(ragRes.value);
      }
      if (docsRes.status === 'fulfilled' && Array.isArray(docsRes.value?.data)) {
        setKbDocs(docsRes.value.data);
      }
    } catch (err) {
      console.error('Error fetching research metrics:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllResearchData();
  }, []);

  const handleRunExperiment = async () => {
    setRunning(true);
    try {
      const res = await api.post('/research/run');
      const results = res.data.results || [];
      if (results.length > 0) {
        setMetrics((prev) => [...results, ...prev]);
        setSelectedRunId(res.data.run_id);
      }
      setBenchmarks(res.data.benchmarks || []);
      if (res.data.status === 'NO_DATA') {
        toast.warning(
          'Evaluation Dataset Empty',
          'Submit a live complaint or index a Knowledge Base document first to evaluate.'
        );
      } else {
        toast.success(
          'Benchmark Run Complete',
          `Comparative ablation '${res.data.run_id}' executed across live system records.`
        );
      }
    } catch (err) {
      toast.error('Experiment Run Failed', err.response?.data?.detail || 'Execution error.');
    } finally {
      setRunning(false);
    }
  };

  // Group all metric rows by run_id to power Experiment History
  const experimentRuns = useMemo(() => {
    const groups = new Map();
    for (const m of metrics) {
      if (!groups.has(m.run_id)) {
        groups.set(m.run_id, {
          run_id: m.run_id,
          timestamp: m.timestamp,
          rows: [],
        });
      }
      groups.get(m.run_id).rows.push(m);
    }
    return Array.from(groups.values());
  }, [metrics]);

  const activeRunMetrics = useMemo(() => {
    if (!experimentRuns.length) return [];
    const found = experimentRuns.find((r) => r.run_id === selectedRunId) || experimentRuns[0];
    return found.rows;
  }, [experimentRuns, selectedRunId]);

  const mA = activeRunMetrics.find((m) => m.config_type === 'STANDALONE_LLM');
  const mB = activeRunMetrics.find((m) => m.config_type === 'RAG_LLM');
  const mC = activeRunMetrics.find((m) => m.config_type === 'RAG_VERIFICATION');

  const accuracyChartData = activeRunMetrics.length > 0
    ? [
      {
        name: 'Standalone LLM',
        FactualAccuracy: Number((mA?.factual_accuracy ?? 0).toFixed(1)),
        HallucinationRate: Number((mA?.hallucination_rate ?? 0).toFixed(1)),
        Faithfulness: Number((mA?.faithfulness ?? 0).toFixed(1)),
      },
      {
        name: 'LLM + RAG',
        FactualAccuracy: Number((mB?.factual_accuracy ?? 0).toFixed(1)),
        HallucinationRate: Number((mB?.hallucination_rate ?? 0).toFixed(1)),
        Faithfulness: Number((mB?.faithfulness ?? 0).toFixed(1)),
      },
      {
        name: 'RAG + Verification',
        FactualAccuracy: Number((mC?.factual_accuracy ?? 0).toFixed(1)),
        HallucinationRate: Number((mC?.hallucination_rate ?? 0).toFixed(1)),
        Faithfulness: Number((mC?.faithfulness ?? 0).toFixed(1)),
      },
    ]
    : [];

  const prfChartData = activeRunMetrics.length > 0
    ? [
      {
        name: 'Standalone LLM',
        Precision: Number(((mA?.precision ?? 0) <= 1 ? (mA?.precision ?? 0) * 100 : (mA?.precision ?? 0)).toFixed(1)),
        Recall: Number(((mA?.recall ?? 0) <= 1 ? (mA?.recall ?? 0) * 100 : (mA?.recall ?? 0)).toFixed(1)),
        F1Score: Number(((mA?.f1_score ?? 0) <= 1 ? (mA?.f1_score ?? 0) * 100 : (mA?.f1_score ?? 0)).toFixed(1)),
      },
      {
        name: 'LLM + RAG',
        Precision: Number(((mB?.precision ?? 0) <= 1 ? (mB?.precision ?? 0) * 100 : (mB?.precision ?? 0)).toFixed(1)),
        Recall: Number(((mB?.recall ?? 0) <= 1 ? (mB?.recall ?? 0) * 100 : (mB?.recall ?? 0)).toFixed(1)),
        F1Score: Number(((mB?.f1_score ?? 0) <= 1 ? (mB?.f1_score ?? 0) * 100 : (mB?.f1_score ?? 0)).toFixed(1)),
      },
      {
        name: 'RAG + Verification',
        Precision: Number(((mC?.precision ?? 0) <= 1 ? (mC?.precision ?? 0) * 100 : (mC?.precision ?? 0)).toFixed(1)),
        Recall: Number(((mC?.recall ?? 0) <= 1 ? (mC?.recall ?? 0) * 100 : (mC?.recall ?? 0)).toFixed(1)),
        F1Score: Number(((mC?.f1_score ?? 0) <= 1 ? (mC?.f1_score ?? 0) * 100 : (mC?.f1_score ?? 0)).toFixed(1)),
      },
    ]
    : [];

  const exportBenchmarkJson = () => {
    const payload = {
      exported_at: new Date().toISOString(),
      selected_run_id: selectedRunId || 'none',
      metrics: activeRunMetrics,
      benchmarks,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `benchmark-report-${selectedRunId || 'latest'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Benchmark Exported', 'Downloaded structured JSON ablation metrics.');
  };

  const testCases = Array.isArray(benchmarks) ? benchmarks : [];
  const activeRagPolicy = ragConfigs.find((r) => r.status === 'ACTIVE') || ragConfigs[0];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* 1. Deep Navy Research Benchmark Banner */}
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
              <Badge variant="violet">
                <Cpu className="w-3.5 h-3.5" /> Research &amp; Evaluation Lab
              </Badge>
              <Badge variant="cyan">Empirical NLP Grounding Study</Badge>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Hallucination Detection &amp; RAG Benchmark Suite
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              Comparative ablation telemetry evaluating Standalone LLM vs Hybrid Dense RAG vs Evidence-Grounded NLI Cross-Encoder Verification across live civic datasets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {activeRunMetrics.length > 0 && (
              <Button variant="secondary" size="md" onClick={exportBenchmarkJson}>
                <Download className="w-4 h-4" /> Export JSON
              </Button>
            )}
            <Button variant="cyan" size="md" onClick={handleRunExperiment} disabled={running}>
              <Play className="w-4 h-4" />
              <span>{running ? 'Running Comparative Suite...' : 'Run Comparative Experiment'}</span>
            </Button>
          </div>
        </div>

        {/* Sub-view Tabs for Research Sidebar Navigation */}
        <div className="relative mt-6 pt-4 border-t border-white/10 flex flex-wrap gap-2">
          {[
            { id: 'overview', label: 'Research Dashboard' },
            { id: 'experiments', label: 'Experiments & Model Comparison' },
            { id: 'dataset', label: 'Evaluation Dataset' },
            { id: 'reports', label: 'Evaluation Reports' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSearchParams(t.id === 'overview' ? {} : { tab: t.id })}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${activeResearchTab === t.id
                ? 'bg-cyan-500 text-slate-950'
                : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </motion.section>

      {activeResearchTab === 'dataset' && (
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle>Evaluation Dataset Management</CardTitle>
              <CardDescription>Live indexed civic documents and question-evidence test cases used in comparative benchmarks</CardDescription>
            </div>
            <Link to="/knowledge-base">
              <Button variant="cyan" size="sm">Manage Knowledge Base Corpus →</Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {kbDocs.length === 0 ? (
                <div className="col-span-full p-8 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-slate-500">
                  No evaluation charters uploaded yet. Upload documents in Knowledge Base to benchmark retrieval and verification.
                </div>
              ) : (
                kbDocs.map((doc) => (
                  <div key={doc.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200 dark:border-slate-700 space-y-1">
                    <div className="font-bold truncate">{doc.title}</div>
                    <div className="text-[11px] text-slate-500">{doc.source || 'Gram Panchayat'} · v{doc.version || '1.0'}</div>
                    <Badge variant={doc.status === 'indexed' || doc.indexed_status ? 'supported' : 'warning'}>
                      {doc.status === 'indexed' || doc.indexed_status ? 'Indexed in Vector DB' : 'Pending Index'}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {activeResearchTab === 'reports' && (
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle>Archived Evaluation &amp; Ablation Reports ({experimentRuns.length})</CardTitle>
              <CardDescription>Download structured benchmark JSON reports or compare Config A/B/C runs below</CardDescription>
            </div>
            {activeRunMetrics.length > 0 && (
              <Button variant="teal" size="sm" onClick={exportBenchmarkJson}>
                <Download className="w-3.5 h-3.5" /> Export Active Run Report (JSON)
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {experimentRuns.length === 0 ? (
              <p className="text-slate-500 py-6 text-center">No evaluation reports generated yet. Run a comparative experiment above.</p>
            ) : (
              experimentRuns.map((run) => {
                const cRow = run.rows.find((r) => r.config_type === 'RAG_VERIFICATION');
                return (
                  <div key={run.run_id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="font-mono font-bold">{run.run_id}</span>
                      <div className="text-[11px] text-slate-500">{run.timestamp ? new Date(run.timestamp).toLocaleString() : 'Recorded'}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      {cRow && <Badge variant="supported">Accuracy: {cRow.factual_accuracy.toFixed(1)}% · Hallucination: {cRow.hallucination_rate.toFixed(1)}%</Badge>}
                      <Button size="sm" variant="secondary" onClick={() => setSelectedRunId(run.run_id)}>Select Run</Button>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      )}

      {/* 2. Key Accuracy & Hallucination KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Verified Factual Accuracy"
          subtitle="Config C (RAG + NLI)"
          value={mC ? `${mC.factual_accuracy.toFixed(1)}%` : '—'}
          badge={mA && mC ? `+${(mC.factual_accuracy - mA.factual_accuracy).toFixed(1)}% vs Baseline` : 'Pending Run'}
          icon={Target}
          accent="teal"
        />
        <KpiCard
          title="Hallucination Rate"
          subtitle="Config C residual error"
          value={mC ? `${mC.hallucination_rate.toFixed(1)}%` : '—'}
          badge={mA && mC ? `${(mC.hallucination_rate - mA.hallucination_rate).toFixed(1)}% Reduction` : 'NLI Gated'}
          icon={AlertTriangle}
          accent="rose"
        />
        <KpiCard
          title="Macro F1 Score"
          subtitle="Verification precision-recall"
          value={mC ? mC.f1_score.toFixed(2) : '—'}
          badge={mC ? `Retrieval Recall: ${mC.retrieval_recall.toFixed(1)}%` : 'Awaiting Data'}
          icon={ShieldCheck}
          accent="violet"
        />
        <KpiCard
          title="Pipeline Mean Latency"
          subtitle="End-to-end verified run"
          value={mC ? `${mC.avg_latency.toFixed(2)}s` : '—'}
          badge={experimentRuns.length > 0 ? `${experimentRuns.length} Run(s) Logged` : '0 Runs'}
          icon={Clock}
          accent="cyan"
        />
      </div>

      {/* 3. Side-by-Side Comparison Charts: Accuracy/Hallucination + Precision/Recall/F1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-teal-500" />
              Factual Accuracy vs Hallucination Rate
            </CardTitle>
            <CardDescription>Architecture ablation across selected benchmark run</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {accuracyChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                Execute an experiment run to visualize factual accuracy and hallucination deltas.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={accuracyChartData} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis unit="%" tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B132B',
                      borderColor: 'rgba(6, 182, 212, 0.35)',
                      borderRadius: '12px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                  <Bar dataKey="FactualAccuracy" name="Factual Accuracy (%)" fill="#14B8A6" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="HallucinationRate" name="Hallucination Rate (%)" fill="#F43F5E" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Faithfulness" name="Faithfulness (%)" fill="#06B6D4" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-violet-500" />
              Precision, Recall &amp; F1 Score Comparison
            </CardTitle>
            <CardDescription>Normalized classification performance across configurations (%)</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {prfChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                Execute an experiment run to compare Precision, Recall, and F1.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={prfChartData} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis unit="%" tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B132B',
                      borderColor: 'rgba(124, 58, 237, 0.35)',
                      borderRadius: '12px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                  <Bar dataKey="Precision" name="Precision (%)" fill="#7C3AED" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Recall" name="Recall (%)" fill="#06B6D4" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="F1Score" name="F1 Score (%)" fill="#F59E0B" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 4. System Configuration Evaluation Matrix Table */}
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <CardTitle>System Configuration Evaluation Matrix</CardTitle>
            <CardDescription>
              Run ID: <span className="font-mono font-bold text-cyan-600 dark:text-cyan-300">{selectedRunId || 'None yet'}</span>
            </CardDescription>
          </div>
          <Badge variant="violet">Metric: Exact Match &amp; NLI Entailment</Badge>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-[#111C3D] border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="p-3.5">Architecture Configuration</th>
                <th className="p-3.5">Factual Acc</th>
                <th className="p-3.5">Hallucination</th>
                <th className="p-3.5">Faithfulness</th>
                <th className="p-3.5">Retrieval Recall</th>
                <th className="p-3.5">Precision</th>
                <th className="p-3.5">Recall</th>
                <th className="p-3.5">F1 Score</th>
                <th className="p-3.5">Abstention Acc</th>
                <th className="p-3.5">Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
              {activeRunMetrics.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center font-sans text-xs text-slate-500">
                    {loading
                      ? 'Loading evaluation telemetry...'
                      : 'No benchmark runs recorded yet. Click "Run Comparative Experiment" above to evaluate live system records.'}
                  </td>
                </tr>
              ) : (
                [
                  { label: 'Config A: Standalone LLM', row: mA, highlight: 'text-rose-600 dark:text-rose-400', rowCls: '' },
                  { label: 'Config B: LLM + RAG (No Verifier)', row: mB, highlight: 'text-cyan-700 dark:text-cyan-300', rowCls: '' },
                  { label: 'Config C: RAG + Verification (Ours)', row: mC, highlight: 'text-teal-700 dark:text-teal-300', rowCls: 'bg-teal-50/50 dark:bg-teal-500/10 font-bold' },
                ].map(({ label, row, highlight, rowCls }) => (
                  <tr key={label} className={`hover:bg-slate-50 dark:hover:bg-[#111C3D]/60 transition ${rowCls}`}>
                    <td className={`p-3.5 font-sans font-bold ${highlight}`}>{label}</td>
                    <td className={`p-3.5 font-bold ${highlight}`}>{(row?.factual_accuracy ?? 0).toFixed(1)}%</td>
                    <td className="p-3.5">{(row?.hallucination_rate ?? 0).toFixed(1)}%</td>
                    <td className="p-3.5">{(row?.faithfulness ?? 0).toFixed(1)}%</td>
                    <td className="p-3.5">{(row?.retrieval_recall ?? 0).toFixed(1)}%</td>
                    <td className="p-3.5">{(row?.precision ?? 0).toFixed(2)}</td>
                    <td className="p-3.5">{(row?.recall ?? 0).toFixed(2)}</td>
                    <td className="p-3.5">{(row?.f1_score ?? 0).toFixed(2)}</td>
                    <td className="p-3.5">{(row?.abstention_accuracy ?? 0).toFixed(1)}%</td>
                    <td className="p-3.5">{(row?.avg_latency ?? 0).toFixed(2)}s</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* 5. RAG Retrieval Performance + Experiment History + Dataset Management */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* RAG Retrieval Performance */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Database className="w-4 h-4 text-cyan-500" />
              RAG Retrieval Performance
            </CardTitle>
            <CardDescription>Dense vector parameters &amp; corpus coverage</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="space-y-2">
              <div className="flex justify-between font-bold">
                <span>Config B Retrieval Recall</span>
                <span className="text-cyan-600 dark:text-cyan-300">{(mB?.retrieval_recall ?? 0).toFixed(1)}%</span>
              </div>
              <Progress value={mB?.retrieval_recall ?? 0} color="cyan" />
            </div>

            <div className="space-y-2">
              <div className="flex justify-between font-bold">
                <span>Config C Grounded Recall</span>
                <span className="text-teal-600 dark:text-teal-300">{(mC?.retrieval_recall ?? 0).toFixed(1)}%</span>
              </div>
              <Progress value={mC?.retrieval_recall ?? 0} color="teal" />
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Embedding Model:</span>
                <span className="font-mono font-bold">{activeRagPolicy?.embedding_model || 'all-MiniLM-L6-v2'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Top-K Chunks:</span>
                <span className="font-mono font-bold">{activeRagPolicy?.top_k ?? 4}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Similarity Threshold:</span>
                <span className="font-mono font-bold">{activeRagPolicy?.similarity_threshold ?? 0.55}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Indexed Charters:</span>
                <span className="font-mono font-bold">{kbDocs.length} Docs</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Experiment History */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <History className="w-4 h-4 text-violet-500" />
              Experiment History ({experimentRuns.length})
            </CardTitle>
            <CardDescription>Select a recorded ablation run to switch views</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 max-h-72 overflow-y-auto">
            {experimentRuns.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No experiment runs archived yet.</p>
            ) : (
              experimentRuns.map((run) => {
                const isSelected = run.run_id === selectedRunId;
                const cRow = run.rows.find((r) => r.config_type === 'RAG_VERIFICATION');
                return (
                  <button
                    key={run.run_id}
                    type="button"
                    onClick={() => setSelectedRunId(run.run_id)}
                    className={`w-full text-left p-3 rounded-xl border text-xs transition cursor-pointer flex items-center justify-between gap-2 ${isSelected
                      ? 'bg-violet-50 dark:bg-violet-500/15 border-violet-400 text-violet-950 dark:text-white'
                      : 'bg-slate-50 dark:bg-[#111C3D] border-slate-200 dark:border-slate-800 hover:border-cyan-500/40'
                      }`}
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold block truncate">{run.run_id}</span>
                      <span className="text-[10px] text-slate-500">
                        {run.timestamp ? new Date(run.timestamp).toLocaleString() : 'Recorded'}
                      </span>
                    </div>
                    {cRow && (
                      <Badge variant="supported">{cRow.factual_accuracy.toFixed(1)}% Acc</Badge>
                    )}
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Evaluation Dataset Management */}
        <Card className="lg:col-span-4 flex flex-col justify-between">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <FileText className="w-4 h-4 text-teal-500" />
              Evaluation Dataset Corpus
            </CardTitle>
            <CardDescription>Live charters &amp; grounded documents evaluated</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 flex-1 flex flex-col justify-between text-xs">
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {kbDocs.length === 0 ? (
                <p className="text-slate-500 py-4 text-center">No evaluation documents indexed yet.</p>
              ) : (
                kbDocs.slice(0, 5).map((doc) => (
                  <div
                    key={doc.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#111C3D] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <span className="font-semibold truncate">{doc.title}</span>
                    <Badge variant="cyan">v{doc.version || '1.0'}</Badge>
                  </div>
                ))
              )}
            </div>

            <Link to="/knowledge-base" className="w-full pt-2">
              <Button variant="secondary" size="sm" className="w-full justify-between">
                <span>Manage Corpus &amp; Upload PDFs</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* 6. Side-by-Side Question Evaluation Inspector */}
      {testCases.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-cyan-500" />
              Side-by-Side Question Evaluation Inspector
            </CardTitle>
            <CardDescription>Examine how each architecture processed live evaluation queries</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              {testCases.map((tc, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedCaseIdx(idx)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${selectedCaseIdx === idx
                    ? 'bg-gradient-to-r from-[#1E3A8A] to-violet-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-[#111C3D]'
                    }`}
                >
                  Test Case #{idx + 1}
                </button>
              ))}
            </div>

            {testCases[selectedCaseIdx] && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700 space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-500">Evaluation Query</span>
                  <div className="font-bold text-sm text-slate-900 dark:text-white">
                    "{testCases[selectedCaseIdx].question}"
                  </div>
                  {testCases[selectedCaseIdx].expected_answer && (
                    <div className="text-[11px] text-teal-700 dark:text-teal-300 font-semibold pt-0.5">
                      Expected Ground Truth: {testCases[selectedCaseIdx].expected_answer}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 space-y-1.5">
                    <div className="font-bold text-rose-800 dark:text-rose-300">Config A: Standalone LLM</div>
                    <p className="text-rose-900 dark:text-rose-100 leading-relaxed">{testCases[selectedCaseIdx].config_a_answer}</p>
                    <Badge variant="contradicted">{testCases[selectedCaseIdx].config_a_verdict}</Badge>
                  </div>
                  <div className="p-4 rounded-xl bg-cyan-50 dark:bg-cyan-500/10 border border-cyan-200 dark:border-cyan-500/30 space-y-1.5">
                    <div className="font-bold text-cyan-800 dark:text-cyan-300">Config B: LLM + RAG</div>
                    <p className="text-cyan-950 dark:text-cyan-100 leading-relaxed">{testCases[selectedCaseIdx].config_b_answer}</p>
                    <Badge variant="cyan">{testCases[selectedCaseIdx].config_b_verdict}</Badge>
                  </div>
                  <div className="p-4 rounded-xl bg-teal-50 dark:bg-teal-500/10 border border-teal-200 dark:border-teal-500/30 space-y-1.5">
                    <div className="font-bold text-teal-800 dark:text-teal-300">Config C: RAG + Verification</div>
                    <p className="text-teal-950 dark:text-teal-100 leading-relaxed font-medium">{testCases[selectedCaseIdx].config_c_answer}</p>
                    <Badge variant="supported">{testCases[selectedCaseIdx].config_c_verdict}</Badge>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <OperationsAnalyticsPanel />

      <GrievanceFeedbackSection />
    </div>
  );
};

export default ResearchDashboard;
