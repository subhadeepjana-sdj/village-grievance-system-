import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { adminService } from '../services/adminService';
import StatusBadge from '../components/StatusBadge';
import ModerationChannelsPanel from '../components/admin/ModerationChannelsPanel';
import { Button } from '../components/ui';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Filter,
  Image as ImageIcon,
  MapPin,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';

const SERVICE_CATEGORY_GROUPS = [
  {
    group: 'Essential Utilities',
    options: [
      { value: 'Water Supply', dept: 'Village Water Department' },
      { value: 'Sanitation', dept: 'Sanitation & Waste Management' },
      { value: 'Electricity', dept: 'Electricity & Power' },
      { value: 'Street Lighting', dept: 'Roads & Infrastructure' },
      { value: 'Drainage & Sewerage', dept: 'Roads & Infrastructure' },
    ],
  },
  {
    group: 'Infrastructure & Agriculture',
    options: [
      { value: 'Roads & Works', dept: 'Roads & Infrastructure' },
      { value: 'Agriculture & Irrigation', dept: 'Village Water Department' },
      { value: 'Public Buildings & Schools', dept: 'Roads & Infrastructure' },
    ],
  },
  {
    group: 'Health, Welfare & Schemes',
    options: [
      { value: 'Public Health & Clinics', dept: 'Public Health & Schemes' },
      { value: 'Govt Schemes', dept: 'Public Health & Schemes' },
      { value: 'Ration & PDS', dept: 'Public Health & Schemes' },
      { value: 'Pension & Social Welfare', dept: 'Public Health & Schemes' },
    ],
  },
  {
    group: 'Land, Revenue & Civic Services',
    options: [
      { value: 'Land & Revenue Records', dept: 'Public Health & Schemes' },
      { value: 'Birth / Death Certificates', dept: 'Public Health & Schemes' },
      { value: 'Environment & Forestry', dept: 'Sanitation & Waste Management' },
      { value: 'Animal Husbandry & Veterinary', dept: 'Public Health & Schemes' },
    ],
  },
];

const PRIORITY_BADGE = {
  URGENT: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/35',
  HIGH: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/35',
  MEDIUM: 'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30',
  LOW: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

const WORKFLOW_STATUSES = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'ASSIGNED',
  'IN_PROGRESS',
  'AWAITING_CITIZEN_RESPONSE',
  'RESOLVED',
  'REJECTED',
  'REOPENED',
  'ESCALATED',
  'APPEALED',
  'CLOSED',
];

export const PanchayatDashboard = () => {
  const [complaints, setComplaints] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [departments, setDepartments] = useState([]);
  const [villages, setVillages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [msgType, setMsgType] = useState('success');

  // Filter & Pagination states
  const [searchKeyword, setSearchKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [villageFilter, setVillageFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [panelTab, setPanelTab] = useState('triage');

  // Quick Triage Drawer State
  const [triageComplaint, setTriageComplaint] = useState(null);
  const [triageStatus, setTriageStatus] = useState('UNDER_REVIEW');
  const [triageDeptId, setTriageDeptId] = useState('');
  const [triagePriority, setTriagePriority] = useState('MEDIUM');
  const [triageRemarks, setTriageRemarks] = useState('');
  const [updating, setUpdating] = useState(false);

  // Manual Grievance Modal State
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualCategory, setManualCategory] = useState('Water Supply');
  const [manualLocation, setManualLocation] = useState('');
  const [manualCitizenName, setManualCitizenName] = useState('');
  const [manualCitizenPhone, setManualCitizenPhone] = useState('');
  const [manualDescription, setManualDescription] = useState('');
  const [manualImageFile, setManualImageFile] = useState(null);
  const [manualImagePreview, setManualImagePreview] = useState('');
  const [manualImageError, setManualImageError] = useState('');
  const [creating, setCreating] = useState(false);

  const [activeMenuId, setActiveMenuId] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);

  const loadMetadata = useCallback(async () => {
    const [dRes, vRes] = await Promise.allSettled([
      api.get('/departments'),
      adminService.listVillages(),
    ]);
    if (dRes.status === 'fulfilled' && Array.isArray(dRes.value?.data)) {
      setDepartments(dRes.value.data);
    }
    if (vRes.status === 'fulfilled' && Array.isArray(vRes.value)) {
      setVillages(vRes.value);
    }
  }, []);

  const fetchComplaints = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminService.listAdminComplaints({
        q: searchKeyword.trim() || undefined,
        category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
        village_id: villageFilter ? Number(villageFilter) : undefined,
        department_id: deptFilter ? Number(deptFilter) : undefined,
        priority: priorityFilter !== 'ALL' ? priorityFilter : undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        sort: sortBy,
        page,
        page_size: pageSize,
      });
      setComplaints(res.items || []);
      setTotalCount(res.total ?? 0);
      setTotalPages(res.total_pages ?? 1);
    } catch (err) {
      console.error('Failed to fetch admin complaints:', err);
    } finally {
      setLoading(false);
    }
  }, [searchKeyword, categoryFilter, villageFilter, deptFilter, priorityFilter, statusFilter, dateFrom, dateTo, sortBy, page]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    fetchComplaints();
  }, [fetchComplaints]);

  const notifyBanner = (text, type = 'success') => {
    setMsg(text);
    setMsgType(type);
  };

  const handleOpenTriage = (c) => {
    setTriageComplaint(c);
    setTriageStatus(c.status || 'UNDER_REVIEW');
    setTriageDeptId(String(c.department_id || departments[0]?.id || ''));
    setTriagePriority(c.priority || 'MEDIUM');
    setTriageRemarks('');
    setActiveMenuId(null);
  };

  const handleTriageSubmit = async (e) => {
    e.preventDefault();
    if (!triageComplaint) return;
    setUpdating(true);
    try {
      await adminService.updateAdminComplaintStatus(triageComplaint.id, {
        status: triageStatus,
        priority: triagePriority,
        department_id: triageDeptId ? Number(triageDeptId) : undefined,
        remarks: triageRemarks || `Status updated to ${triageStatus} by administrator`,
      });
      notifyBanner(`Complaint ${triageComplaint.complaint_number} updated cleanly.`);
      setTriageComplaint(null);
      fetchComplaints();
    } catch (err) {
      notifyBanner(err?.response?.data?.detail || 'Update failed.', 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleManualImageChange = (file) => {
    setManualImageError('');
    if (!file) return;
    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      setManualImageError('Please select a PNG, JPG, JPEG, or WEBP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setManualImageError('Image exceeds maximum size of 10 MB.');
      return;
    }
    if (manualImagePreview && manualImagePreview.startsWith('blob:')) {
      URL.revokeObjectURL(manualImagePreview);
    }
    setManualImageFile(file);
    setManualImagePreview(URL.createObjectURL(file));
  };

  const clearManualImage = () => {
    if (manualImagePreview && manualImagePreview.startsWith('blob:')) {
      URL.revokeObjectURL(manualImagePreview);
    }
    setManualImageFile(null);
    setManualImagePreview('');
    setManualImageError('');
  };

  const handleCreateManualGrievance = async (e) => {
    e.preventDefault();
    if (!manualTitle.trim()) return;
    setCreating(true);
    const fullDescription = [
      manualDescription.trim() || 'Manual desk grievance recorded at Gram Panchayat Helpdesk Counter.',
      manualCitizenName.trim() ? `Walk-in Citizen: ${manualCitizenName.trim()}` : '',
      manualCitizenPhone.trim() ? `Phone: ${manualCitizenPhone.trim()}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    try {
      const formData = new FormData();
      formData.append('title', manualTitle.trim());
      formData.append('category', manualCategory);
      formData.append('description', fullDescription);
      formData.append('location', manualLocation.trim() || 'Not specified');
      if (manualImageFile) formData.append('file', manualImageFile);
      const res = await api.post('/complaints', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      notifyBanner(`Manual grievance ${res.data?.complaint_number || ''} recorded and saved to database.`);
      setLogModalOpen(false);
      setManualTitle('');
      setManualLocation('');
      setManualDescription('');
      setManualCitizenName('');
      setManualCitizenPhone('');
      clearManualImage();
      setPage(1);
      fetchComplaints();
    } catch (apiErr) {
      notifyBanner(apiErr.response?.data?.detail || 'Failed to log manual grievance.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const resetFilters = () => {
    setSearchKeyword('');
    setStatusFilter('ALL');
    setCategoryFilter('ALL');
    setVillageFilter('');
    setDeptFilter('');
    setPriorityFilter('ALL');
    setDateFrom('');
    setDateTo('');
    setSortBy('newest');
    setPage(1);
  };

  return (
    <div className="space-y-6 max-w-[1440px] mx-auto py-1">
      {/* Top Context Header Banner */}
      <div className="navy-command-surface rounded-3xl px-6 sm:px-8 py-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="text-[10.5px] uppercase font-extrabold tracking-wider text-cyan-300 bg-cyan-500/15 px-3 py-0.5 rounded-full border border-cyan-400/30">
              Grievance Operations Workspace
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            Complaint Management &amp; Administrative Triage
          </h1>
          <p className="text-xs text-slate-300 max-w-2xl">
            Search, filter, sort, assign officers, transfer departments, validate transitions, and audit complete status histories.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex rounded-xl border border-white/15 bg-white/10 p-1">
            <button
              type="button"
              onClick={() => setPanelTab('triage')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                panelTab === 'triage' ? 'bg-cyan-500 text-slate-950' : 'text-slate-200 hover:text-white'
              }`}
            >
              Complaints Queue ({totalCount})
            </button>
            <button
              type="button"
              onClick={() => setPanelTab('moderation')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                panelTab === 'moderation' ? 'bg-cyan-500 text-slate-950' : 'text-slate-200 hover:text-white'
              }`}
            >
              Screening &amp; Channels
            </button>
          </div>
          <Button variant="teal" size="sm" onClick={() => setLogModalOpen(true)}>
            <Plus className="w-4 h-4" /> Log Manual Grievance
          </Button>
        </div>
      </div>

      {panelTab === 'moderation' ? (
        <ModerationChannelsPanel onIntakeCreated={fetchComplaints} />
      ) : (
        <>
          {msg && (
            <div
              className={`p-4 rounded-2xl border text-xs flex items-center justify-between gap-3 shadow-xs ${
                msgType === 'error'
                  ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/35 text-rose-900 dark:text-rose-200'
                  : 'bg-teal-50 dark:bg-teal-500/15 border-teal-200 dark:border-teal-500/35 text-teal-900 dark:text-teal-200'
              }`}
            >
              <div className="flex items-center gap-2">
                {msgType === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
                <span className="font-semibold">{msg}</span>
              </div>
              <button onClick={() => setMsg('')} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Advanced Multi-Filter Bar */}
          <div className="gis-card p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="relative sm:col-span-2">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchKeyword}
                  onChange={(e) => {
                    setSearchKeyword(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search by Complaint ID, Citizen Name, or Subject..."
                  className="w-full pl-9 pr-8 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by status"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] px-3 py-2.5 font-semibold"
              >
                <option value="ALL">All Statuses</option>
                {WORKFLOW_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>

              <select
                value={priorityFilter}
                onChange={(e) => {
                  setPriorityFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by priority"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1E244D] px-3 py-2.5 font-semibold"
              >
                <option value="ALL">All Priorities</option>
                <option value="URGENT">Urgent</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by category"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E244D] px-3 py-2"
              >
                <option value="ALL">All Categories</option>
                {SERVICE_CATEGORY_GROUPS.map((grp) => (
                  <optgroup key={grp.group} label={grp.group}>
                    {grp.options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.value}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>

              <select
                value={deptFilter}
                onChange={(e) => {
                  setDeptFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by department"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E244D] px-3 py-2"
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>

              <select
                value={villageFilter}
                onChange={(e) => {
                  setVillageFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by village"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E244D] px-3 py-2"
              >
                <option value="">All Villages</option>
                {villages.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>

              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
                title="Submitted From Date"
                aria-label="Submitted from date"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E244D] px-3 py-2"
              />

              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                title="Submitted To Date"
                aria-label="Submitted to date"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E244D] px-3 py-2"
              />

              <div className="flex items-center gap-2">
                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Sort complaints"
                  className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E244D] px-3 py-2 font-semibold"
                >
                  <option value="newest">Sort: Newest</option>
                  <option value="oldest">Sort: Oldest</option>
                  <option value="priority">Sort: Priority</option>
                </select>
                <button
                  type="button"
                  onClick={resetFilters}
                  title="Reset Filters"
                  className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold cursor-pointer"
                >
                  <Filter className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* 11-Column Paginated Complaint Management Table */}
          <div className="gis-card overflow-hidden">
            {loading ? (
              <div className="p-12 text-center text-xs text-slate-500 space-y-2">
                <RefreshCw className="w-6 h-6 animate-spin mx-auto text-[#22B8CF]" />
                <p>Loading filtered complaint records...</p>
              </div>
            ) : complaints.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-500 space-y-2">
                <AlertCircle className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="font-bold text-slate-800 dark:text-white">No complaints match your current filters</p>
                <button onClick={resetFilters} className="text-[#4338CA] dark:text-[#22B8CF] font-bold hover:underline cursor-pointer">
                  Clear all filters
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[1180px]">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-[#1E244D]/75 border-b border-slate-200 dark:border-slate-700 text-[10.5px] font-extrabold text-slate-500 dark:text-slate-300 uppercase tracking-wider">
                      <th className="py-3.5 px-4">Complaint ID</th>
                      <th className="py-3.5 px-3">Citizen Name</th>
                      <th className="py-3.5 px-3">Subject</th>
                      <th className="py-3.5 px-3">Category</th>
                      <th className="py-3.5 px-3">Village / Location</th>
                      <th className="py-3.5 px-3">Department</th>
                      <th className="py-3.5 px-3">Priority</th>
                      <th className="py-3.5 px-3">Assigned Officer</th>
                      <th className="py-3.5 px-3">Submitted</th>
                      <th className="py-3.5 px-3">Current Status</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {complaints.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/90 dark:hover:bg-[#1E244D]/45 transition">
                        <td className="py-3.5 px-4 align-top">
                          <Link
                            to={`/admin/complaints/${c.id}`}
                            className="font-mono font-extrabold text-[#4338CA] dark:text-[#22B8CF] hover:underline whitespace-nowrap"
                          >
                            {c.complaint_number}
                          </Link>
                          {c.file_path && (
                            <button
                              type="button"
                              onClick={() => setPreviewImage(c.file_path)}
                              className="mt-1 flex items-center gap-1 text-[10px] text-slate-500 hover:text-cyan-600 cursor-pointer"
                            >
                              <Camera className="w-3 h-3" /> Attachment
                            </button>
                          )}
                        </td>
                        <td className="py-3.5 px-3 align-top font-semibold text-slate-800 dark:text-slate-200">
                          {c.citizen_name || 'Citizen'}
                        </td>
                        <td className="py-3.5 px-3 align-top max-w-[230px]">
                          <Link
                            to={`/admin/complaints/${c.id}`}
                            className="font-bold text-slate-900 dark:text-white hover:text-[#4338CA] dark:hover:text-[#22B8CF] line-clamp-2"
                          >
                            {c.title}
                          </Link>
                        </td>
                        <td className="py-3.5 px-3 align-top">
                          <span className="inline-flex px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-[11px]">
                            {c.category}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 align-top text-slate-700 dark:text-slate-300 max-w-[160px]">
                          <div className="flex items-start gap-1">
                            <MapPin className="w-3.5 h-3.5 text-[#22B8CF] shrink-0 mt-0.5" />
                            <span className="truncate">{c.location || c.village_name}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 align-top font-medium text-slate-800 dark:text-slate-200">
                          {c.department_name || 'Unassigned'}
                        </td>
                        <td className="py-3.5 px-3 align-top">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${PRIORITY_BADGE[c.priority] || PRIORITY_BADGE.MEDIUM}`}>
                            {c.priority}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 align-top text-slate-700 dark:text-slate-300">
                          <div className="flex items-center gap-1">
                            <User className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{c.assigned_officer_name || 'Unassigned'}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 align-top whitespace-nowrap text-slate-500 dark:text-slate-400">
                          {c.created_at ? new Date(c.created_at).toLocaleDateString() : '—'}
                        </td>
                        <td className="py-3.5 px-3 align-top">
                          <div className="space-y-1">
                            <StatusBadge status={c.status} />
                            {c.is_overdue && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-rose-600 dark:text-rose-400">
                                <AlertTriangle className="w-3 h-3" /> Overdue SLA
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-top text-right">
                          <div className="flex items-center justify-end gap-1.5 relative">
                            <Link
                              to={`/admin/complaints/${c.id}`}
                              className="px-2.5 py-1.5 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] text-white font-bold text-[11px] transition"
                            >
                              Manage
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleOpenTriage(c)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-bold cursor-pointer"
                            >
                              Quick
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveMenuId(activeMenuId === c.id ? null : c.id)}
                              className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              aria-label="More complaint actions"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>
                            {activeMenuId === c.id && (
                              <div className="absolute right-0 top-9 z-30 w-44 bg-white dark:bg-[#171B3A] rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 py-1 text-left text-xs">
                                <Link
                                  to={`/track?id=${encodeURIComponent(c.complaint_number)}`}
                                  className="block px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                                  onClick={() => setActiveMenuId(null)}
                                >
                                  Open Timeline Tracker
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(c.complaint_number);
                                    notifyBanner(`Copied ${c.complaint_number} to clipboard.`);
                                    setActiveMenuId(null);
                                  }}
                                  className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  Copy Complaint ID
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination Footer */}
            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                Showing page <strong>{page}</strong> of <strong>{totalPages}</strong> ({totalCount} total records)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 disabled:opacity-40 font-bold cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 disabled:opacity-40 font-bold cursor-pointer"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Quick Triage Slide-over Drawer */}
      {triageComplaint && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs">
          <div className="w-full max-w-xl bg-white dark:bg-[#171B3A] h-full shadow-2xl flex flex-col justify-between border-l border-slate-200 dark:border-slate-700">
            <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-[#4338CA] dark:text-[#22B8CF]">
                    {triageComplaint.complaint_number}
                  </span>
                  <StatusBadge status={triageComplaint.status} />
                  <Link
                    to={`/admin/complaints/${triageComplaint.id}`}
                    className="text-xs font-bold text-[#22B8CF] hover:underline"
                  >
                    Open Full Workspace →
                  </Link>
                </div>
                <h3 className="text-lg font-bold">Quick Triage &amp; Assignment</h3>
              </div>
              <button onClick={() => setTriageComplaint(null)} className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-xs flex-1">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#1E244D]/70 border border-slate-200 dark:border-slate-700 space-y-2">
                <h4 className="font-bold text-sm">{triageComplaint.title}</h4>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{triageComplaint.description}</p>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Citizen: {triageComplaint.citizen_name} · Location: {triageComplaint.location}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-teal-50/70 dark:bg-teal-500/10 border border-teal-200 dark:border-teal-500/30 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-300 shrink-0 mt-0.5" />
                <p className="text-[11px] text-teal-900 dark:text-teal-200">
                  Changes committed here update status history, audit logs, and citizen tracking immediately.
                </p>
              </div>

              <form id="triage-form" onSubmit={handleTriageSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-bold block">Department</label>
                    <select
                      value={triageDeptId}
                      onChange={(e) => setTriageDeptId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E244D] px-3 py-2"
                    >
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold block">Priority</label>
                    <select
                      value={triagePriority}
                      onChange={(e) => setTriagePriority(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E244D] px-3 py-2"
                    >
                      <option value="LOW">LOW</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HIGH">HIGH</option>
                      <option value="URGENT">URGENT</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-bold block">Workflow Status</label>
                  <select
                    value={triageStatus}
                    onChange={(e) => setTriageStatus(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E244D] px-3 py-2"
                  >
                    {WORKFLOW_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold block">Official Remarks</label>
                  <textarea
                    rows={4}
                    value={triageRemarks}
                    onChange={(e) => setTriageRemarks(e.target.value)}
                    placeholder="Enter inspection findings or assignment instructions..."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E244D] p-3"
                  />
                </div>
              </form>
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
              <Button variant="secondary" size="sm" onClick={() => setTriageComplaint(null)}>
                Cancel
              </Button>
              <Button type="submit" form="triage-form" variant="primary" size="sm" disabled={updating}>
                {updating ? 'Saving...' : 'Commit Triage Update'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Grievance Modal */}
      {logModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white dark:bg-[#171B3A] rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase font-extrabold tracking-wider text-[#22B8CF]">Walk-in Citizen Desk</span>
                <h3 className="text-base font-bold">Log Manual Grievance</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearManualImage();
                  setLogModalOpen(false);
                }}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateManualGrievance} className="p-6 space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-bold block">Complaint Title *</label>
                <input
                  type="text"
                  required
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="Enter concise grievance title"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E244D]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold block">Category</label>
                  <select
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E244D]"
                  >
                    {SERVICE_CATEGORY_GROUPS.map((grp) => (
                      <optgroup key={grp.group} label={grp.group}>
                        {grp.options.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.value}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold block">Ward / Location</label>
                  <input
                    type="text"
                    value={manualLocation}
                    onChange={(e) => setManualLocation(e.target.value)}
                    placeholder="e.g., Ward 3, North Market"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E244D]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={manualCitizenName}
                  onChange={(e) => setManualCitizenName(e.target.value)}
                  placeholder="Citizen name (optional)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E244D]"
                />
                <input
                  type="text"
                  value={manualCitizenPhone}
                  onChange={(e) => setManualCitizenPhone(e.target.value)}
                  placeholder="Citizen phone (optional)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E244D]"
                />
              </div>
              <textarea
                rows={3}
                value={manualDescription}
                onChange={(e) => setManualDescription(e.target.value)}
                placeholder="Describe grievance scope..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1E244D]"
              />
              {manualImagePreview ? (
                <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-cyan-300 bg-cyan-50/40 dark:bg-cyan-500/10">
                  <div className="flex items-center gap-3 min-w-0">
                    <img src={manualImagePreview} alt="Preview" className="w-12 h-12 rounded-lg object-cover" />
                    <span className="truncate font-semibold">{manualImageFile?.name || 'Evidence Image'}</span>
                  </div>
                  <button type="button" onClick={clearManualImage} className="p-1.5 text-rose-500 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center gap-1 p-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 cursor-pointer">
                  <Upload className="w-4 h-4 text-[#22B8CF]" />
                  <span className="font-semibold">Click to attach site photo (PNG, JPG, WEBP)</span>
                  <span className="text-[11px] text-slate-400 flex items-center gap-1"><ImageIcon className="w-3 h-3" /> Max 10 MB</span>
                  <input type="file" accept="image/png,image/jpeg,image/jpg,image/webp" className="hidden" onChange={(e) => handleManualImageChange(e.target.files?.[0])} />
                </label>
              )}
              {manualImageError && <p className="text-rose-500 text-[11px] font-semibold">{manualImageError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" size="sm" onClick={() => { clearManualImage(); setLogModalOpen(false); }}>Cancel</Button>
                <Button type="submit" variant="primary" size="sm" disabled={creating}>
                  {creating ? 'Recording...' : <><Check className="w-3.5 h-3.5" /> Submit Grievance</>}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Evidence Image Modal */}
      {previewImage && (
        <div onClick={() => setPreviewImage(null)} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
          <div onClick={(e) => e.stopPropagation()} className="bg-white dark:bg-[#171B3A] rounded-2xl overflow-hidden max-w-2xl w-full border border-slate-200 dark:border-slate-700 shadow-2xl">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="font-bold text-xs flex items-center gap-1.5"><Camera className="w-4 h-4" /> Evidence Photo</span>
              <button onClick={() => setPreviewImage(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 flex items-center justify-center max-h-[70vh] overflow-hidden bg-slate-100 dark:bg-slate-900">
              <img src={previewImage} alt="Evidence Preview" className="max-h-[65vh] w-auto object-contain rounded-lg" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PanchayatDashboard;
