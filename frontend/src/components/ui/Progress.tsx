import React from 'react';
import { cn } from '../../lib/utils';

interface ProgressProps {
  value: number;
  max?: number;
  color?: 'cyan' | 'violet' | 'teal' | 'emerald' | 'rose' | 'amber';
  className?: string;
  barClassName?: string;
}

const COLOR_MAP = {
  cyan: 'from-cyan-500 to-sky-400',
  violet: 'from-violet-600 to-indigo-500',
  teal: 'from-teal-500 to-emerald-400',
  emerald: 'from-emerald-500 to-teal-400',
  rose: 'from-rose-500 to-pink-500',
  amber: 'from-amber-500 to-orange-400',
};

export const Progress: React.FC<ProgressProps> = ({
  value,
  max = 100,
  color = 'cyan',
  className,
  barClassName,
}) => {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div
      className={cn(
        'h-2 w-full rounded-full bg-slate-200/80 dark:bg-slate-800/90 overflow-hidden',
        className
      )}
    >
      <div
        className={cn(
          'h-full rounded-full bg-gradient-to-r transition-all duration-500 ease-out',
          COLOR_MAP[color],
          barClassName
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
};
