import React from 'react';
import { FileText, PlusCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/utils';

interface EmptyStateProps {
  title?: string;
  description?: string;
  actionText?: string;
  actionLink?: string;
  icon?: React.ElementType;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title = 'No records found',
  description = 'There are no active items to display.',
  actionText,
  actionLink,
  icon: Icon = FileText,
  className,
}) => {
  return (
    <div
      className={cn(
        'p-8 sm:p-10 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B132B]/70 text-center space-y-3 max-w-lg mx-auto',
        className
      )}
    >
      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500/15 to-violet-500/15 border border-cyan-500/20 flex items-center justify-center mx-auto">
        <Icon className="w-6 h-6 text-cyan-600 dark:text-cyan-400" />
      </div>
      <h3 className="font-bold text-sm text-slate-900 dark:text-white">{title}</h3>
      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{description}</p>
      {actionText && actionLink && (
        <Link
          to={actionLink}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#1E3A8A] to-violet-600 hover:brightness-110 text-white font-bold text-xs transition shadow-md"
        >
          <PlusCircle className="w-4 h-4" /> {actionText}
        </Link>
      )}
    </div>
  );
};

export default EmptyState;
