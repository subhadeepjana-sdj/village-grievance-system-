import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { GitBranch, ShieldAlert, Play, Plus, RefreshCw, Clock, CheckCircle2 } from 'lucide-react';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import governanceService, { OfficerItem } from '../../services/governanceService';
import operationsService, {
  BackgroundJobRunItem,
  ComplaintEscalationItem,
  EscalationRuleItem,
  RoutingRuleItem,
} from '../../services/operationsService';

export const RoutingEscalationsPanel: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [subTab, setSubTab] = useState<'routing' | 'rules' | 'escalations' | 'jobs'>('escalations');
  const [routingRules, setRoutingRules] = useState<RoutingRuleItem[]>([]);
  const [escRules, setEscRules] = useState<EscalationRuleItem[]>([]);
  const [escalations, setEscalations] = useState<ComplaintEscalationItem[]>([]);
  const [jobRuns, setJobRuns] = useState<BackgroundJobRunItem[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: number; name: string }>>([]);
  const [officers, setOfficers] = useState<OfficerItem[]>([]);

  // New routing rule state
  const [rrName, setRrName] = useState('');
  const [rrCategory, setRrCategory] = useState('');
  const [rrKeywords, setRrKeywords] = useState('');
  const [rrLocation, setRrLocation] = useState('');
  const [rrDeptId, setRrDeptId] = useState('');
  const [rrOfficerId, setRrOfficerId] = useState('');

  // New escalation rule state
  const [erName, setErName] = useState('');
  const [erCategory, setErCategory] = useState('Default');
  const [erLevel, setErLevel] = useState('1');
  const [erHours, setErHours] = useState('24');
  const [erRole, setErRole] = useState('ADMIN');
  const [erNotifyCitizen, setErNotifyCitizen] = useState(false);

  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState('');

  const loadAll = async () => {
    setBusy(true);
    try {
      const [rr, er, esc, jobs, depts, offs] = await Promise.allSettled([
        operationsService.listRoutingRules(),
        operationsService.listEscalationRules(),
        operationsService.listAllEscalations(),
        operationsService.listJobRuns(),
        api.get('/departments'),
        governanceService.listOfficers({ is_active: true }),
      ]);
      if (rr.status === 'fulfilled') setRoutingRules(rr.value || []);
      if (er.status === 'fulfilled') setEscRules(er.value || []);
      if (esc.status === 'fulfilled') setEscalations(esc.value || []);
      if (jobs.status === 'fulfilled') setJobRuns(jobs.value || []);
      if (depts.status === 'fulfilled') setDepartments(depts.value?.data || []);
      if (offs.status === 'fulfilled') setOfficers(offs.value || []);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleRunSweep = async () => {
    setBusy(true);
    try {
      const res = await operationsService.runEscalationSweep();
      setBanner(
        `Sweep completed: evaluated ${res.evaluated_complaints} active complaint(s), created ${res.escalations_created} escalation(s), emitted ${res.reminders_emitted} reminder(s).`
      );
      await loadAll();
    } catch (err: any) {
      setBanner(err?.response?.data?.detail || 'Sweep failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRoutingRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rrDeptId) return;
    setBusy(true);
    try {
      await operationsService.createRoutingRule({
        name: rrName,
        category: rrCategory || undefined,
        keywords: rrKeywords.split(',').map((s) => s.trim()).filter(Boolean),
        location_pattern: rrLocation || undefined,
        target_department_id: Number(rrDeptId),
        target_officer_id: rrOfficerId ? Number(rrOfficerId) : null,
      });
      setRrName('');
      setRrCategory('');
      setRrKeywords('');
      setRrLocation('');
      setBanner('Routing rule saved.');
      await loadAll();
    } catch (err: any) {
      setBanner(err?.response?.data?.detail || 'Failed to save routing rule.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateEscalationRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await operationsService.createEscalationRule({
        name: erName,
        category: erCategory || 'Default',
        level: Number(erLevel),
        trigger_after_hours: Number(erHours),
        target_role: erRole,
        notify_citizen: erNotifyCitizen,
      });
      setErName('');
      setBanner('Escalation rule created.');
      await loadAll();
    } catch (err: any) {
      setBanner(err?.response?.data?.detail || 'Failed to save escalation rule.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="gis-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'escalations', label: `Active Escalations (${escalations.length})` },
            { id: 'routing', label: `Auto Routing Rules (${routingRules.length})` },
            { id: 'rules', label: `Escalation Tiers (${escRules.length})` },
            { id: 'jobs', label: `Background Jobs (${jobRuns.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                subTab === t.id ? 'bg-[#0047BA] text-white' : 'bg-[#F8FAFC] text-[#64748B] hover:text-[#1A202C]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {(isAdmin || user?.role === 'PANCHAYAT_STAFF') && (
            <button type="button" disabled={busy} onClick={handleRunSweep} className="btn-gis-primary text-xs !py-2 !px-3.5">
              <Play className="w-3.5 h-3.5" /> Run SLA &amp; Escalation Sweep
            </button>
          )}
          <button
            type="button"
            onClick={loadAll}
            className="px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs font-bold text-[#1A202C] inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {banner && (
        <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-900 flex justify-between">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner('')} className="font-bold cursor-pointer">
            ×
          </button>
        </div>
      )}

      {subTab === 'escalations' && (
        <div className="gis-card p-5 space-y-3 text-xs">
          <h3 className="text-sm font-black text-[#1A202C] flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-red-600" /> Recorded Complaint Escalations
          </h3>
          {escalations.length === 0 ? (
            <p className="text-[#64748B] py-4 text-center">No overdue or manual escalations logged yet.</p>
          ) : (
            <div className="space-y-2.5">
              {escalations.map((e) => (
                <div key={e.id} className="p-3.5 rounded-xl border border-red-200 bg-red-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-black text-[10px]">
                        Level {e.level} • {e.is_auto ? 'AUTO' : 'MANUAL'}
                      </span>
                      <Link to={`/admin/complaints/${e.complaint_id}`} className="font-mono font-bold text-[#0047BA] hover:underline">
                        {e.complaint_number}
                      </Link>
                      <span className="font-bold text-[#1A202C]">{e.complaint_title}</span>
                    </div>
                    <p className="text-[#334155]">{e.reason}</p>
                    <p className="text-[11px] text-[#64748B]">
                      {new Date(e.created_at).toLocaleString()}
                      {e.escalated_to_name ? ` • Escalated To: ${e.escalated_to_name}` : ''}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'routing' && (
        <div className="space-y-4">
          {isAdmin && (
            <form onSubmit={handleCreateRoutingRule} className="gis-card p-5 space-y-3 text-xs">
              <h3 className="text-sm font-black text-[#1A202C] flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-[#0047BA]" /> Add Automatic Department Routing Rule
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input required placeholder="Rule Name *" value={rrName} onChange={(e) => setRrName(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                <input placeholder="Category Match (e.g. Water Supply)" value={rrCategory} onChange={(e) => setRrCategory(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                <input placeholder="Keywords CSV (handpump, tap, leak)" value={rrKeywords} onChange={(e) => setRrKeywords(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                <input placeholder="Location / Ward Pattern (e.g. Ward 4)" value={rrLocation} onChange={(e) => setRrLocation(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                <select required value={rrDeptId} onChange={(e) => setRrDeptId(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2">
                  <option value="">Target Department *</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <select value={rrOfficerId} onChange={(e) => setRrOfficerId(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2">
                  <option value="">Auto-pick Dept Nodal Officer</option>
                  {officers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </div>
              <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2 !px-4">
                <Plus className="w-3.5 h-3.5" /> Add Routing Rule
              </button>
            </form>
          )}

          <div className="gis-card p-5 space-y-2.5 text-xs">
            {routingRules.map((r) => (
              <div key={r.id} className="p-3.5 rounded-xl border border-[#EAEEF4] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-[#1A202C]">{r.name} → <span className="text-[#0047BA]">{r.target_department_name}</span></div>
                  <div className="text-[11px] text-[#64748B]">
                    Category: {r.category || 'Any'} • Keywords: {r.keywords.join(', ') || 'None'} • Officer: {r.target_officer_name || 'Dept Nodal'}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                  Weight {r.priority_weight}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'rules' && (
        <div className="space-y-4">
          {isAdmin && (
            <form onSubmit={handleCreateEscalationRule} className="gis-card p-5 space-y-3 text-xs">
              <h3 className="text-sm font-black text-[#1A202C]">Add Escalation Tier Rule</h3>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input required placeholder="Rule Name *" value={erName} onChange={(e) => setErName(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                <input placeholder="Category (or Default)" value={erCategory} onChange={(e) => setErCategory(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                <input type="number" min={1} max={5} value={erLevel} onChange={(e) => setErLevel(e.target.value)} placeholder="Level (1-3)" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                <input type="number" min={1} max={720} value={erHours} onChange={(e) => setErHours(e.target.value)} placeholder="Hours past SLA" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <select value={erRole} onChange={(e) => setErRole(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2">
                  <option value="DEPARTMENT_OFFICIAL">Department Nodal</option>
                  <option value="ADMIN">Administrator</option>
                  <option value="APPELLATE_OFFICER">Appellate Authority</option>
                </select>
                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                  <input type="checkbox" checked={erNotifyCitizen} onChange={(e) => setErNotifyCitizen(e.target.checked)} />
                  Notify Citizen on Escalation
                </label>
                <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2 !px-4">Add Tier</button>
              </div>
            </form>
          )}

          <div className="gis-card p-5 space-y-2.5 text-xs">
            {escRules.map((er) => (
              <div key={er.id} className="p-3.5 rounded-xl border border-[#EAEEF4] bg-[#F8FAFC] flex justify-between gap-2">
                <div>
                  <span className="font-bold text-[#1A202C]">Level {er.level}: {er.name}</span>
                  <div className="text-[11px] text-[#64748B]">
                    Category: {er.category} • Triggers +{er.trigger_after_hours}h past SLA • Target: {er.target_role}
                  </div>
                </div>
                <span className="text-[11px] font-bold text-[#0047BA]">{er.is_active ? 'Active' : 'Disabled'}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'jobs' && (
        <div className="gis-card p-5 space-y-2.5 text-xs">
          <h3 className="text-sm font-black text-[#1A202C] flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#0047BA]" /> Background Job Execution Ledger
          </h3>
          {jobRuns.length === 0 ? (
            <p className="text-[#64748B] py-4 text-center">No scheduled/manual SLA sweep runs yet.</p>
          ) : (
            jobRuns.map((j) => (
              <div key={j.id} className="p-3 rounded-xl border border-[#EAEEF4] bg-[#F8FAFC] flex justify-between gap-2">
                <div>
                  <div className="font-bold text-[#1A202C] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    {j.job_name} {j.run_key ? `(${j.run_key})` : ''}
                  </div>
                  <div className="text-[11px] text-[#64748B]">{j.details_json}</div>
                </div>
                <span className="text-[11px] font-bold">{j.status} ({j.processed_count} items)</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default RoutingEscalationsPanel;
