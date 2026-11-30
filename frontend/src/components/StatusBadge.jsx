import React from 'react';
import {
  FileCheck,
  Clock,
  UserCheck,
  Search,
  Wrench,
  CheckCircle2,
  XCircle,
  Lock,
  RotateCcw,
  Flame,
  Scale,
} from 'lucide-react';

const statusConfig = {
  SUBMITTED: {
    bg: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    icon: FileCheck,
    label: 'Submitted',
  },
  ACKNOWLEDGED: {
    bg: 'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30',
    icon: Clock,
    label: 'Acknowledged',
  },
  ASSIGNED: {
    bg: 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
    icon: UserCheck,
    label: 'Assigned',
  },
  UNDER_REVIEW: {
    bg: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
    icon: Search,
    label: 'Under Review',
  },
  IN_PROGRESS: {
    bg: 'bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30',
    icon: Wrench,
    label: 'In Progress',
  },
  AWAITING_CITIZEN_RESPONSE: {
    bg: 'bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-500/30',
    icon: Clock,
    label: 'Awaiting Response',
  },
  RESOLVED: {
    bg: 'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30',
    icon: CheckCircle2,
    label: 'Resolved',
  },
  REJECTED: {
    bg: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
    icon: XCircle,
    label: 'Rejected',
  },
  REOPENED: {
    bg: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
    icon: RotateCcw,
    label: 'Reopened',
  },
  ESCALATED: {
    bg: 'bg-rose-50 text-rose-800 border-rose-300 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/35',
    icon: Flame,
    label: 'Escalated',
  },
  APPEALED: {
    bg: 'bg-purple-50 text-purple-800 border-purple-300 dark:bg-purple-500/20 dark:text-purple-300 dark:border-purple-500/35',
    icon: Scale,
    label: 'Appealed',
  },
  CLOSED: {
    bg: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
    icon: Lock,
    label: 'Closed',
  },
};

const StatusBadge = ({ status }) => {
  const normalized = status ? status.toUpperCase() : 'SUBMITTED';
  const config = statusConfig[normalized] || statusConfig.SUBMITTED;
  const Icon = config.icon;

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${config.bg}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{config.label}</span>
    </span>
  );
};

export default StatusBadge;
