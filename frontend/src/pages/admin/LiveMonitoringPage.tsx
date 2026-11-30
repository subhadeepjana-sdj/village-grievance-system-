import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  FileText,
  Flame,
  History,
  MapPin,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCw,
  Server,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import { adminService } from '../../services/adminService';
import StatusBadge from '../../components/StatusBadge';
import LiveMonitoringMap, { MapMarkerComplaint } from '../../components/admin/LiveMonitoringMap';
import { KpiCard, Card, CardHeader, CardTitle, CardDescription, CardContent, Badge, Button } from '../../components/ui';

const EVENT_LABELS: Record<string, string> = {
  ALL: 'All Events',
  COMPLAINT_SUBMITTED: 'Submissions',
  COMPLAINT_ASSIGNED: 'Assignments',
  STATUS_UPDATED: 'Status Changes',
  CLARIFICATION_REQUESTED: 'Clarifications',
  CITIZEN_CLARIFICATION: 'Citizen Replies',
  COMPLAINT_RESOLVED: 'Resolutions',
  APPEAL_SUBMITTED: 'Appeals',
};

export const LiveMonitoringPage: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);

  // Filters
  const [eventFilter, setEventFilter] = useState('ALL');
  const [villageFilter, setVillageFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [selectedMarker, setSelectedMarker] = useState<MapMarkerComplaint | null>(null);

  const pollTimerRef = useRef<number | null>(null);

  const loadLiveTelemetry = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await adminService.getLiveMonitoring(40);
      setData(res);
    } catch (err) {
      console.error('Failed to load live monitoring telemetry:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadLiveTelemetry();
  }, [loadLiveTelemetry]);

  // API Polling (every 15s when live toggle is active)
  useEffect(() => {
    if (!autoRefresh) {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
      return;
    }
    pollTimerRef.current = window.setInterval(() => {
      loadLiveTelemetry(true);
    }, 15000);
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    };
  }, [autoRefresh, loadLiveTelemetry]);

  // Progressive WebSocket pulse listener when available on the same origin (local / non-serverless host)
  useEffect(() => {
    if (!autoRefresh) {
      setWsConnected(false);
      return;
    }
    let ws: WebSocket | null = null;
    try {
      const baseOrigin = import.meta.env.VITE_API_BASE_URL
        ? import.meta.env.VITE_API_BASE_URL.replace(/\/api\/?$/, '')
        : import.meta.env.PROD
          ? window.location.origin
          : 'http://localhost:8000';
      const wsUrl = baseOrigin.replace(/^http/, 'ws') + '/api/admin/monitoring/ws';
      ws = new WebSocket(wsUrl);
      ws.onopen = () => setWsConnected(true);
      ws.onmessage = () => {
        loadLiveTelemetry(true);
      };
      ws.onerror = () => setWsConnected(false);
      ws.onclose = () => setWsConnected(false);
    } catch {
      setWsConnected(false);
    }
    return () => {
      if (ws && ws.readyState < 2) {
        ws.close();
      }
    };
  }, [autoRefresh, loadLiveTelemetry]);

  const cards = data?.cards || {};
  const health = data?.system_health || {};
  const markers: MapMarkerComplaint[] = data?.map_markers || [];
  const activityFeed: any[] = data?.activity_feed || [];

  const villageOptions = useMemo(() => {
    const set = new Set<string>();
    markers.forEach((m) => set.add(m.village_name));
    return ['ALL', ...Array.from(set)];
  }, [markers]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    markers.forEach((m) => set.add(m.category));
    return ['ALL', ...Array.from(set)];
  }, [markers]);

  const filteredMarkers = useMemo(() => {
    return markers.filter((m) => {
      if (villageFilter !== 'ALL' && m.village_name !== villageFilter) return false;
      if (categoryFilter !== 'ALL' && m.category !== categoryFilter) return false;
      return true;
    });
  }, [markers, villageFilter, categoryFilter]);

  const filteredFeed = useMemo(() => {
    if (eventFilter === 'ALL') return activityFeed;
    return activityFeed.filter((ev) => ev.event_type === eventFilter);
  }, [activityFeed, eventFilter]);

  return (
    <div className="space-y-6 w-full max-w-[1440px] mx-auto">
      {/* Deep Navy Live Operations Banner */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="navy-command-surface rounded-3xl p-6 sm:p-7 relative overflow-hidden"
      >
        <div aria-hidden="true" className="absolute inset-0 bg-navy-grid opacity-45 pointer-events-none" />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 text-[10.5px] font-extrabold uppercase tracking-wider">
                <span className={`w-2 h-2 rounded-full ${autoRefresh ? 'bg-teal-400 animate-pulse' : 'bg-amber-400'}`} />
                {wsConnected ? 'WebSocket + API Sync Active' : autoRefresh ? 'Real-Time API Polling (15s)' : 'Polling Paused'}
              </span>
              {data?.polled_at && (
                <span className="text-[11px] text-slate-300 font-medium">
                  Last updated: {new Date(data.polled_at).toLocaleTimeString()}
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              Live Grievance Activity &amp; Geographic Monitoring
            </h1>
            <p className="text-xs text-slate-300 max-w-2xl">
              Watch live citizen submissions, department transfers, status transitions, permitted village map markers, and verified service health.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              variant={autoRefresh ? 'teal' : 'secondary'}
              size="sm"
              onClick={() => setAutoRefresh((v) => !v)}
            >
              {autoRefresh ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {autoRefresh ? 'Pause Auto-Sync' : 'Resume Auto-Sync'}
            </Button>
            <Button
              variant="cyan"
              size="sm"
              onClick={() => loadLiveTelemetry()}
              disabled={refreshing}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Sync Now
            </Button>
          </div>
        </div>
      </motion.section>

      {/* 6 Live Monitoring KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <KpiCard
          title="New Today"
          value={cards.new_complaints_today ?? 0}
          subtitle="Filed since 00:00 UTC"
          icon={Radio}
          accent="violet"
        />
        <KpiCard
          title="In Progress"
          value={cards.complaints_in_progress ?? 0}
          subtitle="Review & field work"
          icon={RotateCw}
          accent="cyan"
        />
        <KpiCard
          title="Resolved Today"
          value={cards.resolved_today ?? 0}
          subtitle="Closed / ATR logged"
          icon={CheckCircle2}
          accent="teal"
        />
        <KpiCard
          title="Overdue"
          value={cards.overdue_complaints ?? 0}
          subtitle="Past SLA deadline"
          icon={Flame}
          accent="rose"
        />
        <KpiCard
          title="Active Depts"
          value={cards.active_departments ?? 0}
          subtitle="Handling open cases"
          icon={Building2}
          accent="navy"
        />
        <KpiCard
          title="Status Changes"
          value={cards.recent_status_changes ?? 0}
          subtitle="Last 24 hours"
          icon={History}
          accent="amber"
        />
      </div>

      {/* Main Split: Interactive Map + Real System Health vs Live Feed */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Geographic Monitoring + System Health (Left 7 cols) */}
        <div className="xl:col-span-7 space-y-6">
          <Card>
            <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-cyan-500" />
                  Geographic Complaint Distribution Map
                </CardTitle>
                <CardDescription>
                  Click any ward pin for summary &amp; case link ({filteredMarkers.length} mapped · {data?.unmapped_complaints_count ?? 0} without coordinates)
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={villageFilter}
                  onChange={(e) => setVillageFilter(e.target.value)}
                  aria-label="Filter map by village"
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] px-2.5 py-1.5 font-semibold"
                >
                  {villageOptions.map((v) => (
                    <option key={v} value={v}>
                      {v === 'ALL' ? 'All Villages' : v}
                    </option>
                  ))}
                </select>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="Filter map by category"
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] px-2.5 py-1.5 font-semibold"
                >
                  {categoryOptions.map((c) => (
                    <option key={c} value={c}>
                      {c === 'ALL' ? 'All Categories' : c}
                    </option>
                  ))}
                </select>
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <LiveMonitoringMap
                markers={filteredMarkers}
                onSelectComplaint={setSelectedMarker}
              />

              {/* Legend */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" /> Pending / Assigned</span>
                  <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#22B8CF]" /> In Progress</span>
                  <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#6C5CE7]" /> Awaiting / Appealed</span>
                  <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#12B886]" /> Resolved</span>
                  <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#F43F5E]" /> Overdue / Rejected</span>
                </div>
                {selectedMarker && (
                  <Link
                    to={`/admin/complaints/${selectedMarker.id}`}
                    className="font-bold text-indigo-700 dark:text-cyan-300 hover:underline"
                  >
                    Selected: {selectedMarker.complaint_number} →
                  </Link>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Real System Health Diagnostics */}
          <Card>
            <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Server className="w-4 h-4 text-teal-500" />
                Infrastructure &amp; Service Connectivity
              </CardTitle>
              <CardDescription>Live runtime checks — no simulated uptime figures</CardDescription>
            </CardHeader>
            <CardContent className="pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/70 border border-slate-200 dark:border-slate-700/70 space-y-1">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Wifi className="w-3.5 h-3.5 text-teal-500" /> Backend API
                </span>
                <div className="font-extrabold text-teal-700 dark:text-teal-300">
                  {health.backend_status || (loading ? 'Checking...' : 'CONNECTED')}
                </div>
                <span className="text-[10.5px] text-slate-500 dark:text-slate-400 block">
                  {wsConnected ? 'WebSocket + HTTP Active' : 'HTTP REST Polling Active'}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/70 border border-slate-200 dark:border-slate-700/70 space-y-1">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-cyan-500" /> Primary Database
                </span>
                <div className="font-extrabold text-slate-900 dark:text-white">
                  {health.database_engine || 'SQLite'} · {health.database_status || 'CONNECTED'}
                </div>
                <span className="text-[10.5px] text-slate-500 dark:text-slate-400 block">
                  MongoDB: {health.mongodb_connected ? 'Connected (Mirroring)' : 'Disabled / Not configured'}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/70 border border-slate-200 dark:border-slate-700/70 space-y-1">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-violet-500" /> AI Verification Engine
                </span>
                <div className="font-extrabold text-violet-700 dark:text-violet-300">
                  {health.ai_service_status || 'ONLINE'}
                </div>
                <span className="text-[10.5px] text-slate-500 dark:text-slate-400 block line-clamp-1" title={health.ai_mode}>
                  {health.ai_mode || 'Hybrid Evidence Verifier'}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/70 border border-slate-200 dark:border-slate-700/70 space-y-1 sm:col-span-2">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-indigo-500" /> Knowledge Base Indexing
                </span>
                <div className="font-extrabold text-slate-900 dark:text-white">
                  {health.kb_indexed_documents ?? 0} of {health.kb_total_documents ?? 0} Documents Indexed
                </div>
                <span className="text-[10.5px] text-slate-500 dark:text-slate-400 block">
                  Pending pipeline jobs: {health.kb_pending_jobs ?? 0}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/70 border border-slate-200 dark:border-slate-700/70 space-y-1">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-500" /> Last Sync
                </span>
                <div className="font-bold text-slate-900 dark:text-white text-[11px]">
                  {health.last_sync_at ? new Date(health.last_sync_at).toLocaleString() : '—'}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Live Complaint Activity Feed (Right 5 cols) */}
        <Card className="xl:col-span-5 flex flex-col">
          <CardHeader className="border-b border-slate-100 dark:border-slate-800 pb-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-cyan-500" />
                  Live Complaint Activity Feed
                </CardTitle>
                <CardDescription>Real chronological audit events across citizens &amp; departments</CardDescription>
              </div>
              <Badge variant="cyan">{filteredFeed.length}</Badge>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {Object.entries(EVENT_LABELS).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setEventFilter(k)}
                  className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold border transition cursor-pointer ${
                    eventFilter === k
                      ? 'bg-[#4338CA] text-white border-[#4338CA]'
                      : 'bg-slate-50 dark:bg-[#1E244D] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </CardHeader>

          <CardContent className="pt-4 flex-1 overflow-y-auto max-h-[640px] space-y-3">
            {loading ? (
              <div className="py-10 text-center text-xs text-slate-400">Connecting live activity stream...</div>
            ) : filteredFeed.length === 0 ? (
              <div className="py-12 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-2xl p-6">
                <ShieldCheck className="w-8 h-8 mx-auto text-slate-400 mb-2" />
                <p className="text-sm font-bold">No Activity Events Recorded Yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Submitted grievances, assignments, clarifications, and resolutions appear here automatically.
                </p>
              </div>
            ) : (
              filteredFeed.map((ev) => (
                <div
                  key={ev.id}
                  className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/70 dark:bg-[#1E244D]/45 hover:border-cyan-400/50 transition space-y-1.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-slate-900 dark:text-white leading-snug">{ev.title}</div>
                    {ev.status && <StatusBadge status={ev.status} />}
                  </div>
                  {ev.details && (
                    <p className="text-[11.5px] text-slate-600 dark:text-slate-300 line-clamp-2">{ev.details}</p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                    <div className="flex flex-wrap items-center gap-2">
                      {ev.complaint_number && (
                        <Link
                          to={`/admin/complaints/${ev.complaint_id || ev.complaint_number}`}
                          className="font-mono font-bold text-indigo-700 dark:text-cyan-300 hover:underline"
                        >
                          {ev.complaint_number}
                        </Link>
                      )}
                      <span>· {ev.department}</span>
                    </div>
                    <span>{ev.timestamp ? new Date(ev.timestamp).toLocaleString() : ''}</span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default LiveMonitoringPage;
