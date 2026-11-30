import React, { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import grievanceLifecycleService from '../services/grievanceLifecycleService';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/common/EmptyState';
import { KpiCard, GlassPanel, Card, CardHeader, CardTitle, CardDescription, CardContent, Badge, Button } from '../components/ui';
import {
  FileText,
  Clock,
  RotateCw,
  CheckCircle2,
  PlusCircle,
  Search,
  Sparkles,
  MapPin,
  Calendar,
  Building2,
  ChevronRight,
  Send,
  Bell,
  Droplet,
  Construction,
  Zap,
  Trash2,
  ArrowRight,
  ShieldCheck,
  Check,
  AlertTriangle,
} from 'lucide-react';

const LIFECYCLE_STAGES = [
  { key: 'SUBMITTED', label: 'Submitted' },
  { key: 'ACKNOWLEDGED', label: 'Acknowledged' },
  { key: 'ASSIGNED', label: 'Assigned' },
  { key: 'UNDER_REVIEW', label: 'Under Review' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'RESOLVED', label: 'Resolved' },
];

const QUICK_CATEGORIES = [
  { label: 'Water Supply', icon: Droplet, color: 'text-cyan-600 bg-cyan-50 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30' },
  { label: 'Roads & Drainage', icon: Construction, color: 'text-amber-600 bg-amber-50 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30' },
  { label: 'Electricity', icon: Zap, color: 'text-violet-600 bg-violet-50 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30' },
  { label: 'Sanitation', icon: Trash2, color: 'text-teal-600 bg-teal-50 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30' },
];

const AI_QUICK_PROMPTS = [
  'What is the drinking water supply schedule?',
  'How long does SLA inspection take?',
  'Can I appeal a closed complaint?',
];

const CitizenDashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [complaints, setComplaints] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [quickQuestion, setQuickQuestion] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedTimelineId, setSelectedTimelineId] = useState(null);

  useEffect(() => {
    let active = true;
    const loadDashboard = async () => {
      try {
        const [compRes, notifRes, unreadRes] = await Promise.allSettled([
          api.get('/complaints'),
          grievanceLifecycleService.getMyNotifications({ unread_only: false }),
          grievanceLifecycleService.getMyUnreadCount(),
        ]);

        if (!active) return;

        if (compRes.status === 'fulfilled' && Array.isArray(compRes.value?.data)) {
          setComplaints(compRes.value.data);
          if (compRes.value.data.length > 0) {
            setSelectedTimelineId(compRes.value.data[0].id);
          }
        }
        if (notifRes.status === 'fulfilled' && Array.isArray(notifRes.value)) {
          setNotifications(notifRes.value);
        }
        if (unreadRes.status === 'fulfilled') {
          setUnreadCount(unreadRes.value?.unread_count || 0);
        }
      } catch (err) {
        console.error('Failed to load citizen dashboard:', err);
      } finally {
        if (active) setLoading(false);
      }
    };

    loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  const handleQuickAsk = (e, preset) => {
    if (e) e.preventDefault();
    const q = (preset ?? quickQuestion).trim();
    if (!q) return;
    navigate(`/ai-assistant?q=${encodeURIComponent(q)}`);
  };

  const handleMarkNotifRead = async (id) => {
    try {
      await grievanceLifecycleService.markMyNotificationRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // silent
    }
  };

  const total = complaints.length;
  const awaitingReview = complaints.filter((c) => ['SUBMITTED', 'ACKNOWLEDGED', 'UNDER_REVIEW'].includes(c.status)).length;
  const inProgress = complaints.filter((c) => ['ASSIGNED', 'IN_PROGRESS', 'AWAITING_CITIZEN_RESPONSE'].includes(c.status)).length;
  const resolved = complaints.filter((c) => ['RESOLVED', 'CLOSED'].includes(c.status)).length;

  const trackedComplaint = useMemo(() => {
    if (!complaints.length) return null;
    return complaints.find((c) => c.id === selectedTimelineId) || complaints[0];
  }, [complaints, selectedTimelineId]);

  const activeStageIndex = useMemo(() => {
    if (!trackedComplaint) return -1;
    const st = String(trackedComplaint.status || '').toUpperCase();
    if (st === 'CLOSED') return 5;
    if (st === 'AWAITING_CITIZEN_RESPONSE') return 3;
    const idx = LIFECYCLE_STAGES.findIndex((s) => s.key === st);
    return idx >= 0 ? idx : 0;
  }, [trackedComplaint]);

  const filteredComplaints = useMemo(() => {
    return complaints.filter((c) => {
      const q = searchFilter.toLowerCase().trim();
      const matchesQ =
        !q ||
        (c.title || '').toLowerCase().includes(q) ||
        (c.complaint_number || '').toLowerCase().includes(q) ||
        (c.category || '').toLowerCase().includes(q);

      if (!matchesQ) return false;
      if (statusFilter === 'ACTIVE') return !['RESOLVED', 'CLOSED', 'REJECTED'].includes(c.status);
      if (statusFilter === 'RESOLVED') return ['RESOLVED', 'CLOSED'].includes(c.status);
      return true;
    });
  }, [complaints, searchFilter, statusFilter]);

  const greetingTime = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* 1. Welcome Banner (Clean White / Light Civic Identity) */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="relative overflow-hidden rounded-3xl bg-white dark:bg-[#0B132B] border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-sm"
      >
        <div
          aria-hidden="true"
          className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-gradient-to-br from-cyan-400/15 via-teal-400/10 to-violet-500/15 blur-2xl pointer-events-none"
        />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="teal">Citizen Grievance Portal</Badge>
              <Badge variant="cyan">Evidence-Verified SLA</Badge>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Gram Panchayat Chandanpur
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {greetingTime()}, {user?.name?.split(' ')[0] || 'Citizen'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              Submit community issues, monitor live field inspection milestones, and ask questions backed by official Panchayat charters.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link to="/submit">
              <Button variant="primary" size="md">
                <PlusCircle className="w-4 h-4" />
                <span>File New Grievance</span>
              </Button>
            </Link>
            <Link to="/track">
              <Button variant="secondary" size="md">
                <Search className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                <span>Track by ID</span>
              </Button>
            </Link>
          </div>
        </div>
      </motion.section>

      {/* 2. Complaint Statistics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        <KpiCard
          title="Total Filed"
          subtitle="Active & archived cases"
          value={total}
          badge="Portal"
          icon={FileText}
          accent="navy"
          delay={0.03}
        />
        <KpiCard
          title="Pending Review"
          subtitle="Awaiting staff triage"
          value={awaitingReview}
          badge="Queue"
          icon={Clock}
          accent="amber"
          delay={0.07}
        />
        <KpiCard
          title="In Progress"
          subtitle="Field work & clarifications"
          value={inProgress}
          badge="Active"
          icon={RotateCw}
          accent="cyan"
          delay={0.11}
        />
        <KpiCard
          title="Solved & Closed"
          subtitle="Verified redressals"
          value={resolved}
          badge={total > 0 ? `${Math.round((resolved / total) * 100)}%` : '0%'}
          icon={CheckCircle2}
          accent="teal"
          delay={0.15}
        />
      </div>

      {/* 3. Submit Grievance Quick-Card + AI Assistant Glass Widget */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Submit Grievance Card */}
        <Card hoverGlow className="lg:col-span-5 p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Badge variant="violet">Quick Action</Badge>
              <span className="text-[11px] font-semibold text-slate-400">6-Step Guided Form</span>
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Report a Village Issue
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Attach site photos and ward landmarks for automatic department routing and strict SLA accountability.
            </p>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              {QUICK_CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                return (
                  <Link
                    key={cat.label}
                    to="/submit"
                    className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-bold transition hover:scale-[1.01] ${cat.color}`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{cat.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>

          <Link to="/submit" className="w-full">
            <Button variant="cyan" className="w-full justify-between">
              <span>Start Grievance Submission</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </Link>
        </Card>

        {/* Glassmorphic AI Assistant Widget */}
        <GlassPanel accent="cyan" className="lg:col-span-7">
          <div className="p-6 sm:p-7 h-full flex flex-col justify-between space-y-4 navy-command-surface rounded-[calc(1rem-1px)] relative overflow-hidden">
            <div
              aria-hidden="true"
              className="absolute -right-12 -bottom-12 w-56 h-56 rounded-full bg-cyan-500/15 blur-2xl pointer-events-none"
            />
            <div className="relative space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 text-[11px] font-bold uppercase tracking-wider">
                  <Sparkles className="w-3.5 h-3.5" /> Evidence-Grounded AI Widget
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-300">
                  <ShieldCheck className="w-3.5 h-3.5" /> NLI Fact-Checked
                </span>
              </div>

              <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
                Ask about your complaint status or village schemes
              </h2>
              <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
                Every AI response is cross-verified sentence-by-sentence against official Qdrant policy chunks and your live grievance ledger.
              </p>

              <div className="flex flex-wrap gap-2 pt-1">
                {AI_QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleQuickAsk(null, prompt)}
                    className="px-2.5 py-1 rounded-lg bg-white/8 hover:bg-cyan-500/20 border border-white/10 hover:border-cyan-400/40 text-[11px] text-slate-200 transition cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={(e) => handleQuickAsk(e)} className="relative flex flex-col sm:flex-row gap-2.5 pt-2">
              <input
                type="text"
                value={quickQuestion}
                onChange={(e) => setQuickQuestion(e.target.value)}
                placeholder="Ask a verified question (e.g. When will Ward 4 water pipe be inspected?)"
                className="flex-1 px-4 py-2.5 rounded-xl bg-white/95 text-slate-900 text-xs placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400 shadow-sm"
              />
              <Button type="submit" variant="cyan" size="md" className="shrink-0">
                <Send className="w-3.5 h-3.5" /> Ask AI
              </Button>
            </form>
          </div>
        </GlassPanel>
      </div>

      {/* 4. Live Complaint Tracking Timeline + Notifications Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Complaint Tracking Timeline */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-4">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                Live Complaint Tracking Timeline
              </CardTitle>
              <CardDescription>
                Real-time milestone progress for your selected active grievance
              </CardDescription>
            </div>
            {complaints.length > 1 && (
              <select
                aria-label="Select complaint to inspect timeline"
                value={trackedComplaint?.id || ''}
                onChange={(e) => setSelectedTimelineId(Number(e.target.value))}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111C3D] text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                {complaints.slice(0, 6).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.complaint_number} — {c.title.slice(0, 32)}
                  </option>
                ))}
              </select>
            )}
          </CardHeader>

          <CardContent className="pt-5">
            {loading ? (
              <div className="py-8 text-center text-xs text-slate-500 animate-pulse">
                Loading live milestone state...
              </div>
            ) : !trackedComplaint ? (
              <EmptyState
                title="No active complaint to track"
                description="Once you submit a grievance, its stage-by-stage progress from filing to Action Taken Report appears here."
                actionText="Submit Grievance"
                actionLink="/submit"
              />
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-slate-50 dark:bg-[#111C3D] border border-slate-200/80 dark:border-slate-700/60">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-indigo-700 dark:text-cyan-300">
                        {trackedComplaint.complaint_number}
                      </span>
                      <StatusBadge status={trackedComplaint.status} />
                    </div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white mt-1 truncate">
                      {trackedComplaint.title}
                    </p>
                  </div>
                  <Link
                    to={`/citizen/complaints/${trackedComplaint.id}`}
                    className="text-xs font-bold text-cyan-700 dark:text-cyan-300 hover:underline inline-flex items-center gap-1 shrink-0"
                  >
                    Open Full Thread <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {/* Responsive Horizontal Milestone Stepper */}
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 pt-1">
                  {LIFECYCLE_STAGES.map((stage, idx) => {
                    const isCompleted = idx < activeStageIndex;
                    const isCurrent = idx === activeStageIndex;
                    return (
                      <div
                        key={stage.key}
                        className={`p-2.5 rounded-xl border text-center space-y-1.5 transition ${
                          isCurrent
                            ? 'bg-gradient-to-b from-cyan-50 to-white dark:from-cyan-500/20 dark:to-[#0B132B] border-cyan-400 shadow-xs'
                            : isCompleted
                              ? 'bg-teal-50/70 dark:bg-teal-500/10 border-teal-200 dark:border-teal-500/30'
                              : 'bg-slate-50/60 dark:bg-slate-900/40 border-slate-200/70 dark:border-slate-800 opacity-65'
                        }`}
                      >
                        <div
                          className={`w-6 h-6 rounded-full mx-auto flex items-center justify-center text-[10px] font-black ${
                            isCurrent
                              ? 'bg-cyan-500 text-slate-950 ring-4 ring-cyan-500/20'
                              : isCompleted
                                ? 'bg-teal-500 text-white'
                                : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {isCompleted ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                        </div>
                        <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 leading-tight">
                          {stage.label}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {trackedComplaint.status === 'REJECTED' && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2">
                    <span>This complaint was rejected. You can lodge a conflict-checked First Appeal.</span>
                    <Link
                      to={`/citizen/complaints/${trackedComplaint.id}?tab=appeals`}
                      className="font-bold underline shrink-0"
                    >
                      File Appeal →
                    </Link>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Notifications Widget */}
        <Card className="lg:col-span-5 flex flex-col justify-between">
          <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-4">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                Recent Alerts
              </CardTitle>
              <CardDescription>Updates & clarification requests</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && <Badge variant="cyan">{unreadCount} Unread</Badge>}
              <Link
                to="/citizen/notifications"
                className="text-xs font-bold text-indigo-700 dark:text-cyan-300 hover:underline"
              >
                View All
              </Link>
            </div>
          </CardHeader>

          <CardContent className="pt-4 space-y-2.5 flex-1">
            {notifications.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No notifications yet. Official responses and status updates will appear here.
              </div>
            ) : (
              notifications.slice(0, 4).map((n) => (
                <div
                  key={n.id}
                  className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-2.5 transition ${
                    n.is_read
                      ? 'bg-slate-50/60 dark:bg-slate-900/40 border-slate-200/70 dark:border-slate-800/80'
                      : 'bg-cyan-50/50 dark:bg-cyan-500/10 border-cyan-200 dark:border-cyan-500/30'
                  }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white truncate">{n.title}</div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">{n.message}</p>
                    <span className="text-[10px] text-slate-400 block">
                      {n.created_at ? new Date(n.created_at).toLocaleString() : ''}
                    </span>
                  </div>
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => handleMarkNotifRead(n.id)}
                      className="text-[10px] font-bold text-cyan-700 dark:text-cyan-300 hover:underline shrink-0 cursor-pointer"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* 5. Recent Complaints Interactive List */}
      <Card>
        <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-4">
          <div>
            <CardTitle>Your Recent Grievances ({filteredComplaints.length})</CardTitle>
            <CardDescription>
              Select any record to inspect Action Taken Reports (ATR), send reminders, or submit feedback
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Filter by ID or title..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111C3D] text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-bold">
              {['ALL', 'ACTIVE', 'RESOLVED'].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    statusFilter === tab
                      ? 'bg-white dark:bg-[#1C2B59] text-indigo-700 dark:text-cyan-300 shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab === 'ACTIVE' ? 'Open / Active' : 'Solved'}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          {loading ? (
            <div className="p-10 text-center text-xs text-slate-500 space-y-2">
              <div className="w-6 h-6 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin mx-auto" />
              <p>Loading your complaint records...</p>
            </div>
          ) : filteredComplaints.length === 0 ? (
            <EmptyState
              title="No matching grievances found"
              description={
                complaints.length === 0
                  ? 'You currently have no active or historical complaints submitted for Gram Panchayat Chandanpur.'
                  : 'Try clearing your search keyword or status filter.'
              }
              actionText={complaints.length === 0 ? 'Submit Your First Grievance' : undefined}
              actionLink={complaints.length === 0 ? '/submit' : undefined}
            />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredComplaints.map((c) => {
                const isOverdue =
                  c.expected_resolution_date &&
                  !['RESOLVED', 'CLOSED', 'REJECTED'].includes(c.status) &&
                  new Date(c.expected_resolution_date) < new Date();

                return (
                  <div
                    key={c.id}
                    onClick={() => navigate(`/citizen/complaints/${c.id}`)}
                    className="py-4 px-3 hover:bg-slate-50 dark:hover:bg-[#111C3D]/70 transition cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl"
                  >
                    <div className="space-y-1.5 max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-extrabold text-xs px-2.5 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-cyan-300 border border-indigo-200/80 dark:border-cyan-500/30">
                          {c.complaint_number}
                        </span>
                        <Badge variant="default">{c.category}</Badge>
                        {isOverdue && (
                          <Badge variant="contradicted">
                            <AlertTriangle className="w-3 h-3" /> SLA Overdue
                          </Badge>
                        )}
                      </div>

                      <h3 className="font-bold text-sm text-slate-900 dark:text-white">{c.title}</h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">{c.description}</p>

                      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                        {c.location && (
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" /> {c.location}
                          </span>
                        )}
                        <span className="flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />{' '}
                          {c.department_name || 'Pending Assignment'}
                        </span>
                        {c.created_at && (
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" /> {new Date(c.created_at).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                      <StatusBadge status={c.status} />
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default CitizenDashboard;
