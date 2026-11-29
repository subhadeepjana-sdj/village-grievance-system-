import React from 'react';

export default function CivicSkeleton() {
  return (
    <div className="w-full max-w-7xl mx-auto py-8 animate-pulse space-y-6">
      <div className="h-8 bg-slate-200 rounded-lg w-1/3 mb-4"></div>
      <div className="h-4 bg-slate-200 rounded w-1/2 mb-8"></div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="h-32 bg-white rounded-xl border border-slate-200 p-6 space-y-3">
          <div className="h-4 bg-slate-200 rounded w-1/2"></div>
          <div className="h-8 bg-slate-200 rounded w-1/4"></div>
        </div>
        <div className="h-32 bg-white rounded-xl border border-slate-200 p-6 space-y-3">
          <div className="h-4 bg-slate-200 rounded w-1/2"></div>
          <div className="h-8 bg-slate-200 rounded w-1/4"></div>
        </div>
        <div className="h-32 bg-white rounded-xl border border-slate-200 p-6 space-y-3">
          <div className="h-4 bg-slate-200 rounded w-1/2"></div>
          <div className="h-8 bg-slate-200 rounded w-1/4"></div>
        </div>
      </div>
      <div className="h-96 bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="h-6 bg-slate-200 rounded w-1/4"></div>
        <div className="space-y-3 pt-4">
          <div className="h-10 bg-slate-100 rounded"></div>
          <div className="h-10 bg-slate-100 rounded"></div>
          <div className="h-10 bg-slate-100 rounded"></div>
          <div className="h-10 bg-slate-100 rounded"></div>
        </div>
      </div>
    </div>
  );
}
