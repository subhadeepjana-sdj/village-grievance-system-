import React from 'react';
import { Link } from 'react-router-dom';
import { Scale, Upload } from 'lucide-react';

export const ComplaintAppealsTab = ({
  appeals,
  canAppeal,
  isCitizen,
  appealReason,
  setAppealReason,
  appealFile,
  setAppealFile,
  busy,
  handleSubmitAppeal,
}) => {
  return (
    <div className="space-y-5">
      {isCitizen && canAppeal && (
        <form onSubmit={handleSubmitAppeal} className="gis-card p-6 space-y-3">
          <h2 className="text-sm font-black text-[#1A202C] flex items-center gap-2">
            <Scale className="w-4 h-4 text-[#0047BA]" /> File an Official Appeal
          </h2>
          <p className="text-xs text-[#64748B]">
            Filing an appeal creates an independent appellate case while preserving your original complaint and Action Taken Report.
          </p>
          <textarea
            required
            minLength={10}
            rows={3}
            value={appealReason}
            onChange={(e) => setAppealReason(e.target.value)}
            placeholder="Explain clearly why the resolution is unsatisfactory or incomplete (min 10 chars)..."
            className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0047BA] cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{appealFile?.name || 'Attach Appeal Evidence (optional)'}</span>
              <input
                type="file"
                className="hidden"
                onChange={(e) => setAppealFile(e.target.files?.[0] || null)}
              />
            </label>
            <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2 !px-4">
              Submit Appeal
            </button>
          </div>
        </form>
      )}

      {isCitizen && !canAppeal && (
        <div className="gis-card p-5 text-xs text-[#64748B]">
          Appeals can be filed once a complaint has reached Resolved, Closed, or Rejected status.
        </div>
      )}

      <div className="gis-card p-6 space-y-3">
        <h2 className="text-sm font-black text-[#1A202C]">Filed Appeals ({appeals.length})</h2>
        {appeals.length === 0 ? (
          <p className="text-xs text-[#64748B]">No appeals filed for this grievance.</p>
        ) : (
          appeals.map((a) => (
            <div key={a.id} className="p-4 rounded-xl border border-[#EAEEF4] bg-[#F8FAFC] space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-bold text-[#0047BA]">{a.appeal_number}</span>
                <span className="font-bold px-2.5 py-0.5 rounded-full bg-white border border-[#E2E8F0]">
                  {a.status.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="text-[#1A202C]">{a.reason}</p>
              {a.assigned_officer_name && (
                <p className="text-[#475569] font-semibold">
                  Reviewing Appellate Authority: <span className="text-[#1A202C]">{a.assigned_officer_name}</span>{' '}
                  <span className="ml-1 inline-block px-2 py-0.5 rounded bg-blue-50 text-[#0047BA] text-[10px]">
                    Conflict-Checked
                  </span>
                </p>
              )}
              {a.decision_reason && (
                <p className="text-emerald-800 font-semibold">Decision Reason: {a.decision_reason}</p>
              )}
              <Link
                to={isCitizen ? '/citizen/appeals' : '/admin/appeals'}
                className="inline-block font-bold text-[#0047BA] hover:underline pt-1"
              >
                Open Full Appeal Timeline →
              </Link>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default ComplaintAppealsTab;
