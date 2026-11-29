import React from 'react';
import { FileText, Paperclip, Upload } from 'lucide-react';

export const ComplaintResolutionTab = ({
  resolutionReport,
  complaint,
  isStaffOrOfficial,
  isResolvedOrClosed,
  user,
  atrDesignation,
  setAtrDesignation,
  atrFile,
  setAtrFile,
  atrInvestigation,
  setAtrInvestigation,
  atrActionTaken,
  setAtrActionTaken,
  atrActionsPerformed,
  setAtrActionsPerformed,
  atrExplanation,
  setAtrExplanation,
  atrMarkResolved,
  setAtrMarkResolved,
  waiveAtr,
  setWaiveAtr,
  waiveReason,
  setWaiveReason,
  busy,
  handleSubmitATR,
  handleResolveStatus,
  apiOrigin,
}) => {
  return (
    <div className="space-y-5">
      {resolutionReport ? (
        <div className="gis-card p-6 space-y-4 border-l-4 border-l-emerald-600">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-emerald-700 font-black text-sm">
              <FileText className="w-4 h-4" /> Official Action Taken Report (ATR)
            </div>
            <span className="text-xs text-[#64748B]">
              Submitted {new Date(resolutionReport.resolution_date).toLocaleString()}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[#F8FAFC] p-3.5 rounded-xl border border-[#EAEEF4]">
            <div>
              <span className="text-[#64748B] block">Submitting Official</span>
              <span className="font-bold text-[#1A202C]">{resolutionReport.officer_name}</span>
            </div>
            <div>
              <span className="text-[#64748B] block">Designation / Department</span>
              <span className="font-bold text-[#1A202C]">
                {resolutionReport.officer_designation} — {resolutionReport.department_name || complaint?.department_name}
              </span>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <h4 className="font-bold text-[#64748B] uppercase text-[11px]">Investigation Findings</h4>
              <p className="text-[#1A202C] mt-0.5 whitespace-pre-wrap">{resolutionReport.investigation_details}</p>
            </div>
            <div>
              <h4 className="font-bold text-[#64748B] uppercase text-[11px]">Action Taken Summary</h4>
              <p className="text-[#1A202C] mt-0.5 whitespace-pre-wrap">{resolutionReport.action_taken_report}</p>
            </div>
            <div>
              <h4 className="font-bold text-[#64748B] uppercase text-[11px]">Final Resolution Explanation</h4>
              <p className="text-[#1A202C] mt-0.5 whitespace-pre-wrap">{resolutionReport.resolution_explanation}</p>
            </div>
          </div>

          {resolutionReport.supporting_doc_path && (
            <a
              href={`${apiOrigin}${resolutionReport.supporting_doc_path}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0047BA] hover:underline"
            >
              <Paperclip className="w-3.5 h-3.5" />
              {resolutionReport.supporting_doc_name || 'Download Supporting Completion Proof'}
            </a>
          )}
        </div>
      ) : (
        <div className="gis-card p-6 text-xs text-[#64748B]">
          No official Resolution Report (Action Taken Report) has been submitted yet. Complaints require an ATR before closure.
        </div>
      )}

      {isStaffOrOfficial && (
        <form onSubmit={handleSubmitATR} className="gis-card p-6 space-y-3">
          <h2 className="text-sm font-black text-[#1A202C]">Submit Action Taken Report (ATR)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={atrDesignation}
              onChange={(e) => setAtrDesignation(e.target.value)}
              placeholder="Officer Designation (e.g. Junior Engineer)"
              className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
            />
            <label className="rounded-xl border border-dashed border-[#CBD5E1] px-3 py-2 text-xs font-semibold text-[#0047BA] flex items-center gap-2 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{atrFile?.name || 'Attach Completion Proof / Photo (optional)'}</span>
              <input
                type="file"
                className="hidden"
                onChange={(e) => setAtrFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>
          <textarea
            required
            rows={2}
            value={atrInvestigation}
            onChange={(e) => setAtrInvestigation(e.target.value)}
            placeholder="Field investigation details & verification summary *"
            className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
          />
          <textarea
            required
            rows={2}
            value={atrActionTaken}
            onChange={(e) => setAtrActionTaken(e.target.value)}
            placeholder="Action Taken Report (repairs, field work, directives issued) *"
            className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={atrActionsPerformed}
            onChange={(e) => setAtrActionsPerformed(e.target.value)}
            placeholder="Concrete actions performed checklist (optional)"
            className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
          />
          <textarea
            rows={2}
            value={atrExplanation}
            onChange={(e) => setAtrExplanation(e.target.value)}
            placeholder="Plain-language resolution explanation for citizen *"
            className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
          />
          <label className="inline-flex items-center gap-2 text-xs font-bold text-[#1A202C] cursor-pointer">
            <input
              type="checkbox"
              checked={atrMarkResolved}
              onChange={(e) => setAtrMarkResolved(e.target.checked)}
            />
            Immediately mark grievance as RESOLVED upon saving ATR
          </label>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2 !px-4">
              Save Resolution Report
            </button>

            {!isResolvedOrClosed && user?.role === 'ADMIN' && (
              <div className="flex flex-wrap items-center gap-2 border-l border-[#EAEEF4] pl-3">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={waiveAtr}
                    onChange={(e) => setWaiveAtr(e.target.checked)}
                  />
                  Admin Exception Override
                </label>
                {waiveAtr && (
                  <input
                    type="text"
                    value={waiveReason}
                    onChange={(e) => setWaiveReason(e.target.value)}
                    placeholder="Mandatory waiver reason..."
                    className="rounded-lg border border-amber-300 px-2.5 py-1 text-xs"
                  />
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleResolveStatus}
                  className="px-3 py-1.5 rounded-lg border border-[#CBD5E1] text-xs font-bold text-[#1A202C] hover:bg-[#F8FAFC] cursor-pointer"
                >
                  Mark Resolved Direct
                </button>
              </div>
            )}
          </div>
        </form>
      )}
    </div>
  );
};

export default ComplaintResolutionTab;
