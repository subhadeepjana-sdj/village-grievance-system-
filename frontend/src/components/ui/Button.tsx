import React from 'react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'cyan' | 'teal' | 'violet' | 'ghost' | 'danger' | 'navy';
  size?: 'sm' | 'md' | 'lg';
}

const VARIANT_STYLES = {
  primary:
    'bg-gradient-to-r from-[#4338CA] via-[#4F46E5] to-[#6C5CE7] text-white shadow-md shadow-indigo-600/20 hover:shadow-lg hover:shadow-violet-600/25 hover:brightness-105 border border-white/10',
  secondary:
    'bg-white dark:bg-[#171B3A] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:border-cyan-500/60 hover:text-cyan-700 dark:hover:text-cyan-300 shadow-2xs',
  cyan:
    'bg-gradient-to-r from-[#22B8CF] to-cyan-400 text-slate-950 font-bold shadow-md shadow-cyan-500/25 hover:brightness-105 border border-white/20',
  teal:
    'bg-gradient-to-r from-[#12B886] to-teal-500 text-slate-950 font-bold shadow-md shadow-teal-500/25 hover:brightness-105 border border-white/20',
  violet:
    'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-600/25 hover:brightness-105 border border-white/10',
  navy:
    'bg-[#0B132B] hover:bg-[#131F44] text-white border border-cyan-500/30 shadow-md',
  ghost:
    'bg-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60',
  danger:
    'bg-rose-600 hover:bg-rose-700 text-white shadow-sm',
};

const SIZE_STYLES = {
  sm: 'px-3 py-1.5 text-xs rounded-lg',
  md: 'px-4 py-2.5 text-xs sm:text-sm rounded-xl',
  lg: 'px-6 py-3 text-sm rounded-xl',
};

export const Button: React.FC<ButtonProps> = ({
  className,
  variant = 'primary',
  size = 'md',
  children,
  ...props
}) => {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 font-bold transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99]',
        VARIANT_STYLES[variant],
        SIZE_STYLES[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
};
