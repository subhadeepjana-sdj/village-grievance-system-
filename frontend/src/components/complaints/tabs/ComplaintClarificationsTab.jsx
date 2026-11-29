import React from 'react';
import { MessageSquarePlus, Paperclip, Upload, Send } from 'lucide-react';

export const ComplaintClarificationsTab = ({
  clarifications,
  isStaffOrOfficial,
  isCitizen,
  reqClarifyMsg,
  setReqClarifyMsg,
  reqClarifyDocsNote,
  setReqClarifyDocsNote,
  reqClarifyDueDate,
  setReqClarifyDueDate,
  reqClarifyRequiresDoc,
  setReqClarifyRequiresDoc,
  busy,
  handleRequestClarification,
  clarifyReplies,
  setClarifyReplies,
  clarifyFiles,
  setClarifyFiles,
  handleClarificationReply,
  apiOrigin,
}) => {
  return (
    <div className="space-y-5">
      {isStaffOrOfficial && (
        <form onSubmit={handleRequestClarification} className="gis-card p-6 space-y-3">
          <h2 className="text-sm font-black text-[#1A202C] flex items-center gap-2">
            <MessageSquarePlus className="w-4 h-4 text-[#0047BA]" /> Request Clarification from Citizen
          </h2>
          <textarea
            required
            rows={3}
            value={reqClarifyMsg}
            onChange={(e) => setReqClarifyMsg(e.target.value)}
            placeholder="Specify what additional information or verification is needed..."
            className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={reqClarifyDocsNote}
              onChange={(e) => setReqClarifyDocsNote(e.target.value)}
              placeholder="Requested supporting document details (optional)"
              className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
            />
            <input
              type="datetime-local"
              value={reqClarifyDueDate}
              onChange={(e) => setReqClarifyDueDate(e.target.value)}
              className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1A202C] cursor-pointer">
            <input
              type="checkbox"
              checked={reqClarifyRequiresDoc}
              onChange={(e) => setReqClarifyRequiresDoc(e.target.checked)}
            />
            Require supporting document upload from citizen
          </label>
          <div>
            <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2 !px-4">
              Send Clarification Request
            </button>
          </div>
        </form>
      )}

      <div className="gis-card p-6 space-y-4">
        <h2 className="text-sm font-black text-[#1A202C]">Clarification Thread ({clarifications.length})</h2>
        {clarifications.length === 0 ? (
          <p className="text-xs text-[#64748B]">No clarification requests have been issued on this grievance.</p>
        ) : (
          clarifications.map((clar) => (
            <div key={clar.id} className="p-4 rounded-xl border border-[#EAEEF4] bg-[#F8FAFC] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#0047BA]">
                  Requested by {clar.requested_by_name || 'Official'}
                </span>
                <div className="flex items-center gap-2">
                  {clar.due_date && (
                    <span className="text-amber-800 font-semibold">
                      Due: {new Date(clar.due_date).toLocaleDateString()}
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                      clar.status === 'OPEN' ? 'bg-purple-100 text-purple-800' : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {clar.status}
                  </span>
                </div>
              </div>
              <p className="text-xs text-[#1A202C] font-medium">{clar.message}</p>
              {clar.requested_documents_note && (
                <p className="text-xs text-[#475569]">
                  <span className="font-bold">Requested Documents:</span> {clar.requested_documents_note}
                </p>
              )}

              {(clar.responses || []).map((resp) => (
                <div key={resp.id} className="p-3 rounded-lg bg-white border border-[#E2E8F0] text-xs space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                    <span className="font-bold text-[#1A202C]">Response by {resp.citizen_name || 'Citizen'}</span>
                    <span>{new Date(resp.created_at).toLocaleString()}</span>
                  </div>
                  <p className="text-[#1A202C]">{resp.response_text}</p>
                  {resp.attachment_path && (
                    <a
                      href={`${apiOrigin}${resp.attachment_path}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#0047BA] font-bold hover:underline"
                    >
                      <Paperclip className="w-3 h-3" /> {resp.attachment_name || 'Attached Document'}
                    </a>
                  )}
                </div>
              ))}

              {isCitizen && clar.status === 'OPEN' && (
                <div className="p-3 rounded-lg bg-white border border-purple-200 space-y-2">
                  <textarea
                    rows={2}
                    value={clarifyReplies[clar.id] || ''}
                    onChange={(e) => setClarifyReplies((p) => ({ ...p, [clar.id]: e.target.value }))}
                    placeholder="Type your response to this clarification request..."
                    className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0047BA] cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{clarifyFiles[clar.id]?.name || 'Upload Supporting Proof'}</span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) =>
                          setClarifyFiles((p) => ({ ...p, [clar.id]: e.target.files?.[0] || null }))
                        }
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleClarificationReply(clar.id)}
                      className="btn-gis-primary text-xs !py-1.5 !px-3.5"
                    >
                      <Send className="w-3 h-3" /> Submit Response
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default ComplaintClarificationsTab;
