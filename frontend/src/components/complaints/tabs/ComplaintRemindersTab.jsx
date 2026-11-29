import React from 'react';
import { BellRing } from 'lucide-react';

export const ComplaintRemindersTab = ({
  reminders,
  lastReminder,
  isCitizen,
  isResolvedOrClosed,
  isStaffOrOfficial,
  reminderMsg,
  setReminderMsg,
  busy,
  handleSendReminder,
  ackNotes,
  setAckNotes,
  handleAckReminder,
}) => {
  return (
    <div className="gis-card p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-black text-[#1A202C]">Grievance Reminders</h2>
          <p className="text-xs text-[#64748B]">
            {lastReminder
              ? `Last reminder sent: ${new Date(lastReminder.created_at).toLocaleString()}`
              : 'No reminders have been sent yet.'}
          </p>
        </div>
      </div>

      {isCitizen && !isResolvedOrClosed && (
        <form onSubmit={handleSendReminder} className="p-4 rounded-xl bg-[#F8FAFC] border border-[#EAEEF4] space-y-3">
          <label className="text-xs font-bold text-[#1A202C] block">
            Send Follow-Up Reminder to Responsible Official
          </label>
          <textarea
            rows={2}
            value={reminderMsg}
            onChange={(e) => setReminderMsg(e.target.value)}
            placeholder="Optional note regarding urgency or delay..."
            className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs"
          />
          <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2 !px-4">
            <BellRing className="w-3.5 h-3.5" /> {busy ? 'Sending...' : 'Submit Reminder'}
          </button>
        </form>
      )}

      {reminders.length === 0 ? (
        <p className="text-xs text-[#64748B]">No reminder history for this complaint.</p>
      ) : (
        <div className="space-y-3">
          {reminders.map((r) => (
            <div key={r.id} className="p-4 rounded-xl border border-[#EAEEF4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[#0047BA]">Reminder #{r.reminder_number}</span>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      r.status === 'ACKNOWLEDGED'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {r.status}
                  </span>
                  <span className="text-[#94A3B8]">{new Date(r.created_at).toLocaleString()}</span>
                </div>
                {r.message && <p className="text-[#1A202C]">{r.message}</p>}
                {r.acknowledgement_note && (
                  <p className="text-emerald-800 font-medium">Official Ack: {r.acknowledgement_note}</p>
                )}
              </div>

              {isStaffOrOfficial && r.status !== 'ACKNOWLEDGED' && (
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="text"
                    placeholder="Ack note..."
                    value={ackNotes[r.id] || ''}
                    onChange={(e) => setAckNotes((p) => ({ ...p, [r.id]: e.target.value }))}
                    className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleAckReminder(r.id)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                  >
                    Acknowledge
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default ComplaintRemindersTab;
