import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Clock, Cpu, Save, Scale, Settings, ShieldCheck } from 'lucide-react';
import { adminService, ActiveConfigBundle, NotificationPreferences } from '../../services/adminService';
import grievanceLifecycleService from '../../services/grievanceLifecycleService';
import { useToast } from '../../context/ToastContext';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Badge, Button } from '../../components/ui';

export const PlatformSettingsPage: React.FC = () => {
  const toast = useToast();
  const [slaPolicies, setSlaPolicies] = useState<any[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [bundle, setBundle] = useState<ActiveConfigBundle | null>(null);
  const [savingSla, setSavingSla] = useState<string | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const loadSettings = async () => {
    const [slaRes, prefRes, bunRes] = await Promise.allSettled([
      grievanceLifecycleService.getSLAPolicies(),
      adminService.getNotificationPreferences(),
      adminService.getActiveConfigBundle(),
    ]);
    if (slaRes.status === 'fulfilled') setSlaPolicies(slaRes.value || []);
    if (prefRes.status === 'fulfilled') setPrefs(prefRes.value);
    if (bunRes.status === 'fulfilled') setBundle(bunRes.value);
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSaveSla = async (policy: any) => {
    setSavingSla(policy.category);
    try {
      await grievanceLifecycleService.upsertSLAPolicy({
        category: policy.category,
        sla_hours: Number(policy.sla_hours),
        reminder_cooldown_hours: Number(policy.reminder_cooldown_hours),
        max_reminders: Number(policy.max_reminders),
      });
      toast.success('SLA Policy Updated', `${policy.category} resolution target set to ${policy.sla_hours}h.`);
    } catch (err: any) {
      toast.error('SLA Save Failed', err?.response?.data?.detail || 'Admin permissions required.');
    } finally {
      setSavingSla(null);
    }
  };

  const handleSavePrefs = async () => {
    if (!prefs) return;
    setSavingPrefs(true);
    try {
      const updated = await adminService.updateNotificationPreferences(prefs);
      setPrefs(updated);
      toast.success('Alert Preferences Saved', 'Platform alert routing & escalation SLA rules updated.');
    } catch (err: any) {
      toast.error('Save Failed', err?.response?.data?.detail || 'Could not update preferences.');
    } finally {
      setSavingPrefs(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <section className="navy-command-surface rounded-3xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <Badge variant="cyan">System Administration</Badge>
          <h1 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
            <Settings className="w-5 h-5 text-cyan-300" />
            Platform Settings, SLA Policies &amp; Governance Controls
          </h1>
          <p className="text-xs text-slate-300 max-w-2xl">
            Configure category SLA deadlines, reminder spam thresholds, active NLI/RAG parameters, and alert escalations.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link to="/admin/notifications" className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5 text-cyan-300" /> Alerts Inbox
          </Link>
          <Link to="/admin/appeals" className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5">
            <Scale className="w-3.5 h-3.5 text-violet-300" /> Appeals Desk
          </Link>
        </div>
      </section>

      {/* Configurable SLA Policies */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Clock className="w-4 h-4 text-[#22B8CF]" /> Category SLA &amp; Reminder Throttling Rules
          </CardTitle>
          <CardDescription>Controls automatic SLA target dates applied when new complaints are registered</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 uppercase text-[11px]">
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 px-3">SLA Target (Hours)</th>
                <th className="py-2 px-3">Reminder Cooldown (Hours)</th>
                <th className="py-2 px-3">Max Reminders</th>
                <th className="py-2 pl-3 text-right">Save</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {slaPolicies.map((pol) => (
                <tr key={pol.category}>
                  <td className="py-3 pr-3 font-bold">{pol.category}</td>
                  <td className="py-3 px-3">
                    <input
                      type="number"
                      min={1}
                      value={pol.sla_hours}
                      onChange={(e) =>
                        setSlaPolicies((prev) =>
                          prev.map((p) => (p.category === pol.category ? { ...p, sla_hours: Number(e.target.value) } : p))
                        )
                      }
                      className="w-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] px-2.5 py-1.5"
                    />
                  </td>
                  <td className="py-3 px-3">
                    <input
                      type="number"
                      min={1}
                      value={pol.reminder_cooldown_hours}
                      onChange={(e) =>
                        setSlaPolicies((prev) =>
                          prev.map((p) =>
                            p.category === pol.category ? { ...p, reminder_cooldown_hours: Number(e.target.value) } : p
                          )
                        )
                      }
                      className="w-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] px-2.5 py-1.5"
                    />
                  </td>
                  <td className="py-3 px-3">
                    <input
                      type="number"
                      min={1}
                      value={pol.max_reminders}
                      onChange={(e) =>
                        setSlaPolicies((prev) =>
                          prev.map((p) =>
                            p.category === pol.category ? { ...p, max_reminders: Number(e.target.value) } : p
                          )
                        )
                      }
                      className="w-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] px-2.5 py-1.5"
                    />
                  </td>
                  <td className="py-3 pl-3 text-right">
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={savingSla === pol.category}
                      onClick={() => handleSaveSla(pol)}
                    >
                      <Save className="w-3.5 h-3.5" /> Save
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Bottom Split: Alert Preferences + Active AI Model/RAG Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Bell className="w-4 h-4 text-[#6C5CE7]" /> Notification &amp; Escalation Controls
            </CardTitle>
            <CardDescription>Configure smart grouping &amp; automated overdue escalations</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            {prefs ? (
              <>
                <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200 dark:border-slate-700 cursor-pointer">
                  <span className="font-bold">Smart Notification Grouping</span>
                  <input
                    type="checkbox"
                    checked={prefs.smart_grouping_enabled}
                    onChange={(e) => setPrefs({ ...prefs, smart_grouping_enabled: e.target.checked })}
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200 dark:border-slate-700 cursor-pointer">
                  <span className="font-bold">Auto SLA Overdue Escalation</span>
                  <input
                    type="checkbox"
                    checked={prefs.auto_escalation_enabled}
                    onChange={(e) => setPrefs({ ...prefs, auto_escalation_enabled: e.target.checked })}
                  />
                </label>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold">Default Escalation SLA Window (Hours)</span>
                  <input
                    type="number"
                    min={1}
                    value={prefs.escalation_sla_hours}
                    onChange={(e) => setPrefs({ ...prefs, escalation_sla_hours: Number(e.target.value) })}
                    className="w-24 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E244D] px-3 py-1.5"
                  />
                </div>
                <Button variant="teal" size="sm" onClick={handleSavePrefs} disabled={savingPrefs}>
                  <Save className="w-3.5 h-3.5" /> {savingPrefs ? 'Saving...' : 'Save Notification Settings'}
                </Button>
              </>
            ) : (
              <p className="text-slate-500">Loading alert preferences...</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Cpu className="w-4 h-4 text-[#12B886]" /> Active AI, RAG &amp; Verification Stack
            </CardTitle>
            <CardDescription>Live configuration governing hallucination detection thresholds</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">LLM Model:</span>
                <span className="font-mono font-bold">{bundle?.active_model?.model_identifier || bundle?.active_model?.name || 'Default Active Model'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Embedding Model:</span>
                <span className="font-mono font-bold">{bundle?.active_rag?.embedding_model || 'all-MiniLM-L6-v2'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Top-K Chunks:</span>
                <span className="font-mono font-bold">{bundle?.active_rag?.top_k ?? 4}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Entailment Threshold:</span>
                <span className="font-mono font-bold">{bundle?.active_verification?.supported_threshold ?? 0.65}</span>
              </div>
            </div>
            <Link to="/admin/ai-monitoring?tab=models">
              <Button variant="secondary" size="sm">
                <ShieldCheck className="w-3.5 h-3.5" /> Open Model &amp; RAG Management Console →
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default PlatformSettingsPage;
