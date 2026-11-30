import React from 'react';
import { motion } from 'motion/react';
import { cn } from '../../lib/utils';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'navy' | 'glass' | 'elevated';
  hoverGlow?: boolean;
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(({
  className,
  variant = 'default',
  hoverGlow = false,
  children,
  ...props
}, ref) => {
  const variantClasses = {
    default:
      'bg-white dark:bg-[#0B132B] border border-slate-200/80 dark:border-slate-800/80 text-slate-900 dark:text-slate-100 shadow-xs',
    elevated:
      'bg-slate-50/90 dark:bg-[#111C3D]/90 border border-slate-200 dark:border-slate-700/60 text-slate-900 dark:text-slate-100 shadow-sm',
    navy:
      'bg-gradient-to-br from-[#070D21] via-[#0B132B] to-[#131F44] border border-cyan-500/20 text-slate-100 shadow-xl shadow-slate-950/30',
    glass:
      'bg-white/75 dark:bg-[#0B132B]/75 backdrop-blur-xl border border-slate-200/70 dark:border-cyan-400/20 text-slate-900 dark:text-slate-100 shadow-lg',
  }[variant];

  return (
    <div
      ref={ref}
      className={cn(
        'rounded-2xl transition-all duration-200',
        variantClasses,
        hoverGlow && 'hover:shadow-xl hover:border-cyan-500/40 dark:hover:border-cyan-400/40',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
});
Card.displayName = 'Card';

export const GlassPanel: React.FC<{
  className?: string;
  children: React.ReactNode;
  accent?: 'cyan' | 'violet' | 'teal';
}> = ({ className, children, accent = 'cyan' }) => {
  const accentRing = {
    cyan: 'from-cyan-500/25 via-indigo-500/20 to-teal-500/25',
    violet: 'from-violet-500/25 via-indigo-500/20 to-cyan-500/25',
    teal: 'from-teal-500/25 via-cyan-500/20 to-indigo-500/25',
  }[accent];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
      className={cn(
        'relative rounded-2xl p-[1px] bg-gradient-to-br shadow-lg',
        accentRing,
        className
      )}
    >
      <div className="rounded-[calc(1rem-1px)] bg-white/85 dark:bg-[#081026]/85 backdrop-blur-xl h-full w-full">
        {children}
      </div>
    </motion.div>
  );
};

export const CardHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn('p-5 sm:p-6 pb-3 flex flex-col gap-1', className)} {...props} />
);

export const CardTitle: React.FC<React.HTMLAttributes<HTMLHeadingElement>> = ({ className, ...props }) => (
  <h3 className={cn('text-base font-bold tracking-tight font-heading', className)} {...props} />
);

export const CardDescription: React.FC<React.HTMLAttributes<HTMLParagraphElement>> = ({ className, ...props }) => (
  <p className={cn('text-xs text-slate-500 dark:text-slate-400', className)} {...props} />
);

export const CardContent: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, ...props }) => (
  <div className={cn('p-5 sm:p-6 pt-2', className)} {...props} />
);
