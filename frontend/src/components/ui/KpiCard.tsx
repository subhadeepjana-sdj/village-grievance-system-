import React from 'react';
import { motion } from 'motion/react';
import { cn } from '../../lib/utils';

export type KpiAccent = 'navy' | 'violet' | 'cyan' | 'teal' | 'amber' | 'rose';

const ACCENT_MAP: Record<
  KpiAccent,
  { iconBg: string; iconText: string; bar: string; badge: string; borderHover: string }
> = {
  navy: {
    iconBg: 'bg-indigo-50 dark:bg-indigo-500/15',
    iconText: 'text-indigo-700 dark:text-indigo-300',
    bar: 'from-[#1E3A8A] to-indigo-500',
    badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200',
    borderHover: 'hover:border-indigo-400/50',
  },
  violet: {
    iconBg: 'bg-violet-50 dark:bg-violet-500/15',
    iconText: 'text-violet-700 dark:text-violet-300',
    bar: 'from-violet-600 to-purple-400',
    badge: 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200',
    borderHover: 'hover:border-violet-400/50',
  },
  cyan: {
    iconBg: 'bg-cyan-50 dark:bg-cyan-500/15',
    iconText: 'text-cyan-700 dark:text-cyan-300',
    bar: 'from-cyan-500 to-sky-400',
    badge: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-200',
    borderHover: 'hover:border-cyan-400/50',
  },
  teal: {
    iconBg: 'bg-teal-50 dark:bg-teal-500/15',
    iconText: 'text-teal-700 dark:text-teal-300',
    bar: 'from-teal-500 to-emerald-400',
    badge: 'bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-200',
    borderHover: 'hover:border-teal-400/50',
  },
  amber: {
    iconBg: 'bg-amber-50 dark:bg-amber-500/15',
    iconText: 'text-amber-700 dark:text-amber-300',
    bar: 'from-amber-500 to-orange-400',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
    borderHover: 'hover:border-amber-400/50',
  },
  rose: {
    iconBg: 'bg-rose-50 dark:bg-rose-500/15',
    iconText: 'text-rose-700 dark:text-rose-300',
    bar: 'from-rose-500 to-pink-500',
    badge: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200',
    borderHover: 'hover:border-rose-400/50',
  },
};

export interface KpiCardProps {
  title: string;
  subtitle?: string;
  value: React.ReactNode;
  badge?: string;
  icon: React.ElementType;
  accent?: KpiAccent;
  onClick?: () => void;
  active?: boolean;
  delay?: number;
  className?: string;
  darkSurface?: boolean;
}

export const KpiCard: React.FC<KpiCardProps> = ({
  title,
  subtitle,
  value,
  badge,
  icon: Icon,
  accent = 'cyan',
  onClick,
  active = false,
  delay = 0,
  className,
  darkSurface = false,
}) => {
  const styles = ACCENT_MAP[accent];
  const Comp = onClick ? motion.button : motion.div;

  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay }}
      className={cn(
        'text-left rounded-2xl p-5 border flex flex-col justify-between transition-all duration-200 relative overflow-hidden group',
        darkSurface
          ? 'bg-[#0B132B]/90 border-slate-800 text-slate-100 shadow-lg'
          : 'bg-white dark:bg-[#0B132B] border-slate-200/80 dark:border-slate-800/80 text-slate-900 dark:text-slate-100 shadow-xs',
        onClick && 'cursor-pointer hover:-translate-y-0.5 hover:shadow-lg',
        styles.borderHover,
        active && 'ring-2 ring-cyan-500/50 border-cyan-500',
        className
      )}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0', styles.iconBg)}>
            <Icon className={cn('w-5 h-5', styles.iconText)} />
          </div>
          {badge && (
            <span className={cn('px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide', styles.badge)}>
              {badge}
            </span>
          )}
        </div>
        <div className="mt-3.5">
          <div className={cn('text-sm font-bold', darkSurface ? 'text-slate-100' : 'text-slate-900 dark:text-slate-100')}>
            {title}
          </div>
          {subtitle && (
            <div className={cn('text-[11px] mt-0.5', darkSurface ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400')}>
              {subtitle}
            </div>
          )}
        </div>
      </div>

      <div className="mt-4">
        <div className={cn('text-2xl sm:text-3xl font-black tracking-tight', darkSurface ? 'text-white' : 'text-slate-900 dark:text-white')}>
          {value}
        </div>
        <div className={cn('h-1.5 rounded-full mt-3 w-full bg-gradient-to-r', styles.bar)} />
      </div>
    </Comp>
  );
};
