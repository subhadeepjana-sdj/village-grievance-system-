import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, Check, MailCheck, RefreshCw, Sliders, RotateCcw } from 'lucide-react';
import grievanceLifecycleService, {
  DeliveryLogItem,
  ReminderItem,
  SLAPolicyItem,
} from '../../services/grievanceLifecycleService';

export const NotificationsOpsPanels: React.FC = () => {
  const [subPanel, setSubPanel] = useState<'reminders' | 'delivery' | 'sla'>('reminders');

  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [deliveryLogs, setDeliveryLogs] = useState<DeliveryLogItem[]>([]);
  const [slaPolicies, setSlaPolicies] = useState<SLAPolicyItem[]>([]);

  const [ackNoteById, setAckNoteById] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState('');

  const loadPanelData = async () => {
    setLoading(true);
    try {
      const [remRes, logRes, slaRes] = await Promise.allSettled([
        grievanceLifecycleService.getAdminReminders(),
        grievanceLifecycleService.getDeliveryLogs({ limit: 50 }),
        grievanceLifecycleService.getSLAPolicies(),
      ]);
      if (remRes.status === 'fulfilled') setReminders(remRes.value || []);
      if (logRes.status === 'fulfilled') setDeliveryLogs(logRes.value || []);
      if (slaRes.status === 'fulfilled') setSlaPolicies(slaRes.value || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPanelData();
  }, []);

  const handleAckReminder = async (id: number) => {
    try {
      await grievanceLifecycleService.acknowledgeReminder(
        id,
        ackNoteById[id] || 'Acknowledged by Admin/Official'
      );
      setBanner('Citizen reminder acknowledged.');
      await loadPanelData();
    } catch (err: any) {
      setBanner(err?.response?.data?.detail || 'Could not acknowledge reminder.');
    }
  };

  const handleRetryLog = async (id: number) => {
    try {
      await grievanceLifecycleService.retryDeliveryLog(id);
      setBanner('Delivery retry triggered.');
      await loadPanelData();
    } catch (err: any) {
      setBanner(err?.response?.data?.detail || 'Retry failed.');
    }
  };

  const handleSavePolicy = async (p: SLAPolicyItem) => {
    try {
      await grievanceLifecycleService.upsertSLAPolicy({
        category: p.category,
        sla_hours: p.sla_hours,
        reminder_cooldown_hours: p.reminder_cooldown_hours,
        max_reminders: p.max_reminders,
      });
      setBanner(`Saved SLA policy for ${p.category}.`);
      await loadPanelData();
    } catch (err: any) {
      setBanner(err?.response?.data?.detail || 'Failed to save SLA policy.');
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-[#EAEEF4] shadow-xs p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubPanel('reminders')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              subPanel === 'reminders' ? 'bg-[#0047BA] text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            <BellRing className="w-3.5 h-3.5" />
            Citizen Reminders ({reminders.length})
          </button>
          <button
            type="button"
            onClick={() => setSubPanel('delivery')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              subPanel === 'delivery' ? 'bg-[#0047BA] text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            <MailCheck className="w-3.5 h-3.5" />
            Delivery Logs ({deliveryLogs.length})
          </button>
          <button
            type="button"
            onClick={() => setSubPanel('sla')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              subPanel === 'sla' ? 'bg-[#0047BA] text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            SLA &amp; Reminder Limits
          </button>
        </div>

        <button
          type="button"
          onClick={loadPanelData}
          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer hover:bg-slate-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {banner && (
        <div className="px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-900 flex justify-between">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner('')} className="font-bold cursor-pointer">
            ×
          </button>
        </div>
      )}

      {subPanel === 'reminders' && (
        <div className="space-y-2.5 text-xs">
          {reminders.length === 0 ? (
            <p className="text-slate-500 py-4 text-center">No citizen follow-up reminders submitted yet.</p>
          ) : (
            reminders.map((r) => (
              <div
                key={r.id}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/admin/complaints/${r.complaint_id}`}
                      className="font-mono font-bold text-[#0047BA] hover:underline"
                    >
                      {r.complaint_number || `#${r.complaint_id}`}
                    </Link>
                    <span className="font-semibold text-slate-800">{r.citizen_name || 'Citizen'}</span>
                    <span className="text-slate-500">
                      • {r.department_name || 'Unassigned'} • Reminder #{r.reminder_number}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        r.status === 'ACKNOWLEDGED'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                  {r.message && <p className="text-slate-700">{r.message}</p>}
                  <p className="text-[11px] text-slate-400">
                    Sent: {new Date(r.created_at).toLocaleString()}
                    {r.acknowledgement_note ? ` • Ack: ${r.acknowledgement_note}` : ''}
                  </p>
                </div>

                {r.status !== 'ACKNOWLEDGED' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="text"
                      placeholder="Acknowledgement note..."
                      value={ackNoteById[r.id] || ''}
                      onChange={(e) => setAckNoteById((p) => ({ ...p, [r.id]: e.target.value }))}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleAckReminder(r.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Acknowledge
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {subPanel === 'delivery' && (
        <div className="overflow-x-auto text-xs">
          {deliveryLogs.length === 0 ? (
            <p className="text-slate-500 py-4 text-center">No notification delivery dispatch logs recorded yet.</p>
          ) : (
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th className="py-2 pr-3">Channel</th>
                  <th className="py-2 pr-3">Provider</th>
                  <th className="py-2 pr-3">Recipient</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Retries</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {deliveryLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-3 font-bold text-slate-800">{log.channel}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{log.provider || '-'}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{log.recipient_address || '-'}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          log.status === 'SENT'
                            ? 'bg-emerald-100 text-emerald-700'
                            : log.status === 'FAILED'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {log.status}
                      </span>
                      {log.error_message && (
                        <div className="text-[10px] text-red-600 mt-0.5">{log.error_message}</div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">{log.retry_count}</td>
                    <td className="py-2.5 text-right">
                      {log.status === 'FAILED' && (
                        <button
                          type="button"
                          onClick={() => handleRetryLog(log.id)}
                          className="px-2.5 py-1 rounded-lg bg-[#0047BA] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" /> Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {subPanel === 'sla' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {slaPolicies.map((pol) => (
            <div key={pol.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
              <div className="font-bold text-slate-900">{pol.category}</div>
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-500 block">SLA (hrs)</span>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={pol.sla_hours}
                    onChange={(e) =>
                      setSlaPolicies((prev) =>
                        prev.map((x) => (x.id === pol.id ? { ...x, sla_hours: Number(e.target.value) || 48 } : x))
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-500 block">Cooldown (h)</span>
                  <input
                    type="number"
                    min={1}
                    max={168}
                    value={pol.reminder_cooldown_hours}
                    onChange={(e) =>
                      setSlaPolicies((prev) =>
                        prev.map((x) =>
                          x.id === pol.id ? { ...x, reminder_cooldown_hours: Number(e.target.value) || 12 } : x
                        )
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-500 block">Max Rem.</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={pol.max_reminders}
                    onChange={(e) =>
                      setSlaPolicies((prev) =>
                        prev.map((x) => (x.id === pol.id ? { ...x, max_reminders: Number(e.target.value) || 5 } : x))
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={() => handleSavePolicy(pol)}
                className="w-full py-1.5 rounded-lg bg-[#0047BA] text-white font-bold cursor-pointer"
              >
                Save Policy
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default NotificationsOpsPanels;
