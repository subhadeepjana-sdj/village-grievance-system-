import React, { useEffect, useState } from 'react';
import {
  Users,
  ShieldCheck,
  Scale,
  Search,
  Plus,
  Edit3,
  Power,
  ArrowRightLeft,
  Phone,
  Mail,
  MapPin,
  Building2,
  Award,
  RefreshCw,
  X,
} from 'lucide-react';
import api from '../../api/client';
import { adminService } from '../../services/adminService';
import { useAuth } from '../../context/AuthContext';
import governanceService, {
  AppellateAuthorityItem,
  OfficerItem,
} from '../../services/governanceService';
import AdminPublicContentPanel from '../../components/admin/AdminPublicContentPanel';

export const OfficersDirectoryPage: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [activeTab, setActiveTab] = useState<'directory' | 'nodal' | 'appellate' | 'users' | 'public_cms'>('directory');
  const [officers, setOfficers] = useState<OfficerItem[]>([]);
  const [appellateList, setAppellateList] = useState<AppellateAuthorityItem[]>([]);
  const [systemUsers, setSystemUsers] = useState<any[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: number; name: string }>>([]);

  // Filters
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [nodalOnlyFilter, setNodalOnlyFilter] = useState(false);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add/Edit Officer Modal
  const [officerModalOpen, setOfficerModalOpen] = useState(false);
  const [editingOfficer, setEditingOfficer] = useState<OfficerItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formDesignation, setFormDesignation] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formDeptId, setFormDeptId] = useState('');
  const [formJurisdiction, setFormJurisdiction] = useState('');
  const [formResponsibilities, setFormResponsibilities] = useState('');
  const [formIsNodal, setFormIsNodal] = useState(false);
  const [formCreateAccount, setFormCreateAccount] = useState(false);
  const [formRole, setFormRole] = useState('DEPARTMENT_OFFICIAL');
  const [formPassword, setFormPassword] = useState('');

  // Reassign Open Cases Modal
  const [reassignSource, setReassignSource] = useState<OfficerItem | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState('');
  const [reassignReason, setReassignReason] = useState('');

  // Designate Appellate Authority Form
  const [appOfficerId, setAppOfficerId] = useState('');
  const [appDeptId, setAppDeptId] = useState('');
  const [appLevel, setAppLevel] = useState('1');
  const [appJurisdiction, setAppJurisdiction] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [offRes, appRes, deptRes, usersRes] = await Promise.all([
        governanceService.listOfficers({
          search: search.trim() || undefined,
          department_id: deptFilter ? Number(deptFilter) : undefined,
          is_nodal_officer: activeTab === 'nodal' ? true : nodalOnlyFilter ? true : undefined,
          is_active: activeFilter === 'ACTIVE' ? true : activeFilter === 'INACTIVE' ? false : undefined,
        }),
        governanceService.listAppellateAuthorities({}),
        api.get('/departments'),
        adminService.listUsers().catch(() => []),
      ]);
      setOfficers(offRes);
      setAppellateList(appRes);
      setDepartments(deptRes?.data || []);
      setSystemUsers(Array.isArray(usersRes) ? usersRes : []);
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.detail || 'Failed to load Officer Directory.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeTab, deptFilter, activeFilter, nodalOnlyFilter]);

  const openAddModal = () => {
    setEditingOfficer(null);
    setFormName('');
    setFormDesignation('');
    setFormEmail('');
    setFormPhone('');
    setFormDeptId('');
    setFormJurisdiction('');
    setFormResponsibilities('');
    setFormIsNodal(activeTab === 'nodal');
    setFormCreateAccount(false);
    setFormRole('DEPARTMENT_OFFICIAL');
    setFormPassword('');
    setOfficerModalOpen(true);
  };

  const openEditModal = (off: OfficerItem) => {
    setEditingOfficer(off);
    setFormName(off.name);
    setFormDesignation(off.designation);
    setFormEmail(off.email);
    setFormPhone(off.phone || '');
    setFormDeptId(off.department_id ? String(off.department_id) : '');
    setFormJurisdiction(off.jurisdiction || '');
    setFormResponsibilities(off.responsibilities || '');
    setFormIsNodal(off.is_nodal_officer);
    setFormCreateAccount(false);
    setOfficerModalOpen(true);
  };

  const handleSaveOfficer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      if (editingOfficer) {
        await governanceService.updateOfficer(editingOfficer.id, {
          name: formName,
          designation: formDesignation,
          department_id: formDeptId ? Number(formDeptId) : null,
          jurisdiction: formJurisdiction,
          responsibilities: formResponsibilities,
          phone: formPhone,
          is_nodal_officer: formIsNodal,
        });
        setBanner({ type: 'success', text: `Updated profile for ${formName}.` });
      } else {
        await governanceService.createOfficer({
          name: formName,
          designation: formDesignation,
          email: formEmail,
          phone: formPhone || undefined,
          department_id: formDeptId ? Number(formDeptId) : null,
          jurisdiction: formJurisdiction || undefined,
          responsibilities: formResponsibilities || undefined,
          is_nodal_officer: formIsNodal,
          create_user_account: formCreateAccount,
          user_role: formRole,
          initial_password: formCreateAccount ? formPassword : undefined,
        });
        setBanner({ type: 'success', text: `Added officer ${formName} to directory.` });
      }
      setOfficerModalOpen(false);
      await loadData();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.detail || 'Failed to save officer record.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleNodal = async (off: OfficerItem) => {
    setBusy(true);
    try {
      await governanceService.updateOfficer(off.id, { is_nodal_officer: !off.is_nodal_officer });
      setBanner({
        type: 'success',
        text: `${off.name} ${!off.is_nodal_officer ? 'designated as' : 'removed from'} Nodal Officer.`,
      });
      await loadData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.response?.data?.detail || 'Action failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (off: OfficerItem) => {
    setBusy(true);
    try {
      await governanceService.setOfficerStatus(
        off.id,
        !off.is_active,
        `Status changed via Officer Directory by ${user?.name}`
      );
      setBanner({
        type: 'success',
        text: `${off.name} marked ${!off.is_active ? 'Active' : 'Inactive'}.`,
      });
      await loadData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.response?.data?.detail || 'Failed to update status.' });
    } finally {
      setBusy(false);
    }
  };

  const handleReassignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignSource || !reassignTargetId) return;
    setBusy(true);
    try {
      const res = await governanceService.reassignOfficerComplaints(
        reassignSource.id,
        Number(reassignTargetId),
        reassignReason
      );
      setBanner({
        type: 'success',
        text: `Reassigned ${res.reassigned_count} open complaint(s) from ${reassignSource.name}.`,
      });
      setReassignSource(null);
      setReassignReason('');
      await loadData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.response?.data?.detail || 'Reassignment failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDesignateAppellate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appOfficerId) return;
    setBusy(true);
    try {
      await governanceService.createAppellateAuthority({
        officer_id: Number(appOfficerId),
        department_id: appDeptId ? Number(appDeptId) : null,
        authority_level: Number(appLevel),
        jurisdiction: appJurisdiction || undefined,
      });
      setBanner({ type: 'success', text: 'Appellate Authority designated cleanly.' });
      setAppOfficerId('');
      setAppJurisdiction('');
      await loadData();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.detail || 'Failed to designate Appellate Authority.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAppellateActive = async (auth: AppellateAuthorityItem) => {
    setBusy(true);
    try {
      await governanceService.updateAppellateAuthority(auth.id, { is_active: !auth.is_active });
      setBanner({
        type: 'success',
        text: `Appellate designation updated to ${!auth.is_active ? 'Active' : 'Inactive'}.`,
      });
      await loadData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.response?.data?.detail || 'Update failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="gis-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F0FE] text-[#0047BA] text-[11px] font-bold uppercase tracking-wider mb-2">
            <Users className="w-3.5 h-3.5" /> Governance &amp; Administration
          </div>
          <h1 className="text-2xl font-black text-[#1A202C] tracking-tight">
            Officer Directory, Nodal &amp; Appellate Authorities
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Manage designated grievance officers, nodal coordinators, departmental jurisdictions, caseload reassignments, and independent appellate authorities.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && activeTab !== 'appellate' && (
            <button type="button" onClick={openAddModal} className="btn-gis-primary text-xs !py-2.5 !px-4">
              <Plus className="w-4 h-4" /> Add Officer
            </button>
          )}
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] text-xs font-bold text-[#1A202C] hover:bg-[#F8FAFC] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="font-bold ml-4 cursor-pointer">
            ×
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'directory', label: 'Officer Directory', Icon: Users },
          { id: 'nodal', label: 'Nodal Grievance Officers', Icon: Award },
          { id: 'appellate', label: 'Appellate Authorities', Icon: Scale },
          { id: 'users', label: `System Users & Roles (${systemUsers.length})`, Icon: ShieldCheck },
          { id: 'public_cms', label: 'Help, FAQs & Contacts CMS', Icon: Building2 },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[#0047BA] text-white shadow-xs'
                : 'bg-white border border-[#EAEEF4] text-[#64748B] hover:text-[#1A202C]'
            }`}
          >
            <tab.Icon className="w-3.5 h-3.5" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters (Directory & Nodal) */}
      {(activeTab === 'directory' || activeTab === 'nodal') && (
        <div className="gis-card p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="relative md:col-span-2">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadData()}
              placeholder="Search officer name, designation, email, or jurisdiction..."
              className="w-full rounded-xl border border-[#E2E8F0] pl-9 pr-3 py-2 text-xs"
            />
          </div>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <select
              value={activeFilter}
              onChange={(e) => setActiveFilter(e.target.value as any)}
              className="flex-1 rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active Only</option>
              <option value="INACTIVE">Inactive Only</option>
            </select>
            {activeTab === 'directory' && (
              <label className="inline-flex items-center gap-1 text-xs font-bold text-[#1A202C] cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={nodalOnlyFilter}
                  onChange={(e) => setNodalOnlyFilter(e.target.checked)}
                />
                Nodal
              </label>
            )}
          </div>
        </div>
      )}

      {/* TAB 1 & 2: OFFICER CARDS */}
      {activeTab !== 'appellate' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {loading ? (
            <div className="md:col-span-2 gis-card p-10 text-center text-xs text-[#64748B]">
              Loading officer directory...
            </div>
          ) : officers.length === 0 ? (
            <div className="md:col-span-2 gis-card p-10 text-center text-xs text-[#64748B]">
              No officers match the current filters.
            </div>
          ) : (
            officers.map((off) => (
              <div
                key={off.id}
                className={`gis-card p-5 space-y-3 border-l-4 ${
                  !off.is_active
                    ? 'border-l-slate-300 opacity-75'
                    : off.is_nodal_officer
                    ? 'border-l-[#0047BA]'
                    : 'border-l-[#00A3E0]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-sm font-black text-[#1A202C]">{off.name}</h3>
                      {off.is_nodal_officer && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E8F0FE] text-[#0047BA] border border-[#BFDBFE]">
                          Nodal Officer
                        </span>
                      )}
                      {off.is_appellate_authority && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-800 border border-purple-200">
                          Appellate Authority
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          off.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {off.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#0047BA]">{off.designation}</p>
                  </div>

                  <div className="text-right text-[11px] text-[#64748B] shrink-0">
                    <div>
                      <span className="font-black text-[#1A202C]">{off.active_complaint_count}</span> open
                    </div>
                    <div>
                      <span className="font-bold text-emerald-700">{off.resolved_complaint_count}</span> resolved
                    </div>
                  </div>
                </div>

                {off.responsibilities && <p className="text-xs text-[#475569]">{off.responsibilities}</p>}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-[#64748B]">
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[#0047BA]" />
                    {off.department_name || 'All Panchayat Departments'}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#0047BA]" />
                    {off.jurisdiction || off.village_name || 'Gram Panchayat'}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-[#0047BA]" />
                    {off.email}
                  </span>
                  {off.phone && (
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#0047BA]" />
                      {off.phone}
                    </span>
                  )}
                </div>

                {isAdmin && (
                  <div className="pt-2 border-t border-[#EAEEF4] flex flex-wrap gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => openEditModal(off)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] font-bold text-[#1A202C] hover:bg-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" /> Edit
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleNodal(off)}
                      className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50/50 font-bold text-[#0047BA] hover:bg-blue-50 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Award className="w-3 h-3" /> {off.is_nodal_officer ? 'Unmark Nodal' : 'Make Nodal'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleActive(off)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-bold text-[#475569] hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Power className="w-3 h-3" /> {off.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReassignSource(off);
                        setReassignTargetId('');
                        setReassignReason('');
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50/60 font-bold text-amber-800 hover:bg-amber-50 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowRightLeft className="w-3 h-3" /> Reassign Cases
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: APPELLATE AUTHORITIES */}
      {activeTab === 'appellate' && (
        <div className="space-y-5">
          {isAdmin && (
            <form onSubmit={handleDesignateAppellate} className="gis-card p-5 space-y-3">
              <h2 className="text-sm font-black text-[#1A202C] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0047BA]" /> Designate Appellate Authority
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <select
                  required
                  value={appOfficerId}
                  onChange={(e) => setAppOfficerId(e.target.value)}
                  className="rounded-xl border border-[#E2E8F0] px-3 py-2"
                >
                  <option value="">Select active officer...</option>
                  {officers
                    .filter((o) => o.is_active)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} — {o.designation}
                      </option>
                    ))}
                </select>
                <select
                  value={appDeptId}
                  onChange={(e) => setAppDeptId(e.target.value)}
                  className="rounded-xl border border-[#E2E8F0] px-3 py-2"
                >
                  <option value="">All Departments (Apex)</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <select
                  value={appLevel}
                  onChange={(e) => setAppLevel(e.target.value)}
                  className="rounded-xl border border-[#E2E8F0] px-3 py-2"
                >
                  <option value="1">Level 1 — First Appellate</option>
                  <option value="2">Level 2 — Block / Senior</option>
                  <option value="3">Level 3 — Apex Panchayat</option>
                </select>
                <input
                  type="text"
                  value={appJurisdiction}
                  onChange={(e) => setAppJurisdiction(e.target.value)}
                  placeholder="Jurisdiction scope (optional)"
                  className="rounded-xl border border-[#E2E8F0] px-3 py-2"
                />
              </div>
              <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2 !px-4">
                Designate Appellate Authority
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {appellateList.length === 0 ? (
              <div className="md:col-span-2 gis-card p-8 text-center text-xs text-[#64748B]">
                No Appellate Authorities designated yet.
              </div>
            ) : (
              appellateList.map((a) => (
                <div key={a.id} className="gis-card p-5 space-y-2 border-l-4 border-l-purple-600">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200">
                        Level {a.authority_level} Appellate Authority
                      </span>
                      <h3 className="text-sm font-black text-[#1A202C] mt-1">{a.officer_name}</h3>
                      <p className="text-xs text-[#0047BA] font-semibold">{a.officer_designation}</p>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        a.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {a.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <div className="text-xs text-[#64748B] space-y-1">
                    <div>Scope: {a.department_name || 'All Departments'}</div>
                    {a.jurisdiction && <div>Jurisdiction: {a.jurisdiction}</div>}
                    {a.officer_email && <div>Email: {a.officer_email}</div>}
                  </div>
                  {isAdmin && (
                    <div className="pt-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleToggleAppellateActive(a)}
                        className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-xs font-bold text-[#1A202C] hover:bg-[#F8FAFC] cursor-pointer"
                      >
                        {a.is_active ? 'Deactivate Designation' : 'Reactivate Designation'}
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'users' && (
        <div className="gis-card p-6 space-y-4">
          <div>
            <h2 className="text-base font-black text-slate-900 dark:text-white">System Users &amp; Access Roles</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage RBAC privileges across Citizen, Panchayat Staff, Department Official, Appellate Officer, Researcher, and Admin accounts.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 uppercase text-[11px]">
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 px-3">Email</th>
                  <th className="py-2 px-3">Phone</th>
                  <th className="py-2 px-3">Current Role</th>
                  <th className="py-2 pl-3 text-right">Update Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {systemUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 pr-3 font-bold">{u.name}</td>
                    <td className="py-3 px-3 font-mono">{u.email}</td>
                    <td className="py-3 px-3">{u.phone || '—'}</td>
                    <td className="py-3 px-3">
                      <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-indigo-50 dark:bg-indigo-500/20 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-500/35">
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      {isAdmin ? (
                        <select
                          value={u.role}
                          onChange={async (e) => {
                            const nextRole = e.target.value;
                            try {
                              await adminService.updateUserRole(u.id, { role: nextRole });
                              setBanner({ type: 'success', text: `Updated role for ${u.email} to ${nextRole}.` });
                              loadData();
                            } catch (err: any) {
                              setBanner({ type: 'error', text: err?.response?.data?.detail || 'Role update denied.' });
                            }
                          }}
                          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E244D] px-2.5 py-1.5 font-semibold"
                        >
                          {['CITIZEN', 'PANCHAYAT_STAFF', 'DEPARTMENT_OFFICIAL', 'APPELLATE_OFFICER', 'RESEARCHER', 'ADMIN'].map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-slate-400">Admin only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'public_cms' && <AdminPublicContentPanel />}

      {/* ADD / EDIT OFFICER MODAL */}
      {officerModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveOfficer} className="bg-white rounded-2xl border border-[#EAEEF4] shadow-2xl w-full max-w-lg p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-[#1A202C]">
                {editingOfficer ? `Edit Officer: ${editingOfficer.name}` : 'Add Officer to Directory'}
              </h3>
              <button type="button" onClick={() => setOfficerModalOpen(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                placeholder="Full Name *"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="rounded-xl border border-[#E2E8F0] px-3 py-2"
              />
              <input
                required
                placeholder="Designation *"
                value={formDesignation}
                onChange={(e) => setFormDesignation(e.target.value)}
                className="rounded-xl border border-[#E2E8F0] px-3 py-2"
              />
              <input
                required
                type="email"
                disabled={!!editingOfficer}
                placeholder="Official Email *"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                className="rounded-xl border border-[#E2E8F0] px-3 py-2 disabled:bg-slate-50"
              />
              <input
                placeholder="Phone Number"
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                className="rounded-xl border border-[#E2E8F0] px-3 py-2"
              />
              <select
                value={formDeptId}
                onChange={(e) => setFormDeptId(e.target.value)}
                className="rounded-xl border border-[#E2E8F0] px-3 py-2"
              >
                <option value="">All Departments / General</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <input
                placeholder="Jurisdiction (e.g. Ward 1–4)"
                value={formJurisdiction}
                onChange={(e) => setFormJurisdiction(e.target.value)}
                className="rounded-xl border border-[#E2E8F0] px-3 py-2"
              />
            </div>

            <textarea
              rows={2}
              placeholder="Officer responsibilities & escalation scope..."
              value={formResponsibilities}
              onChange={(e) => setFormResponsibilities(e.target.value)}
              className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2"
            />

            <label className="inline-flex items-center gap-2 font-bold text-[#1A202C] cursor-pointer">
              <input
                type="checkbox"
                checked={formIsNodal}
                onChange={(e) => setFormIsNodal(e.target.checked)}
              />
              Designate as Nodal Grievance Officer
            </label>

            {!editingOfficer && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="inline-flex items-center gap-2 font-bold text-[#1A202C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formCreateAccount}
                    onChange={(e) => setFormCreateAccount(e.target.checked)}
                  />
                  Provision login credentials if email has no account yet
                </label>
                {formCreateAccount && (
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={formRole}
                      onChange={(e) => setFormRole(e.target.value)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
                    >
                      <option value="DEPARTMENT_OFFICIAL">Department Official</option>
                      <option value="APPELLATE_OFFICER">Appellate Officer</option>
                      <option value="PANCHAYAT_STAFF">Panchayat Staff</option>
                    </select>
                    <input
                      type="password"
                      required
                      minLength={8}
                      placeholder="Initial password (8+ chars)"
                      value={formPassword}
                      onChange={(e) => setFormPassword(e.target.value)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOfficerModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2 !px-4">
                {busy ? 'Saving...' : 'Save Officer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* REASSIGN COMPLAINTS MODAL */}
      {reassignSource && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleReassignSubmit} className="bg-white rounded-2xl border border-[#EAEEF4] shadow-2xl w-full max-w-md p-6 space-y-3 text-xs">
            <h3 className="text-base font-black text-[#1A202C]">
              Reassign Open Complaints from {reassignSource.name}
            </h3>
            <p className="text-[#64748B]">
              Historical assignments are preserved; active open complaints will move to the chosen officer.
            </p>
            <select
              required
              value={reassignTargetId}
              onChange={(e) => setReassignTargetId(e.target.value)}
              className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2"
            >
              <option value="">Select active target officer...</option>
              {officers
                .filter((o) => o.is_active && o.id !== reassignSource.id)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.designation})
                  </option>
                ))}
            </select>
            <textarea
              required
              minLength={5}
              rows={2}
              placeholder="Mandatory reassignment justification reason..."
              value={reassignReason}
              onChange={(e) => setReassignReason(e.target.value)}
              className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReassignSource(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2 !px-4">
                Reassign Cases
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default OfficersDirectoryPage;
