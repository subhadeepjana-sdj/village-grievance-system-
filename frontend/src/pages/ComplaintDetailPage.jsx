import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  BellRing,
  Clock,
  MessageSquarePlus,
  FileText,
  Scale,
  Star,
  Send,
  Upload,
  Paperclip,
  ArrowRightLeft,
  Calendar,
  Building2,
  MapPin,
  RefreshCw,
  UserCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import api from '../api/client';
import { complaintService } from '../services/complaintService';
import grievanceLifecycleService from '../services/grievanceLifecycleService';
import governanceService from '../services/governanceService';
import operationsService from '../services/operationsService';
import { adminService } from '../services/adminService';

import ComplaintRemindersTab from '../components/complaints/tabs/ComplaintRemindersTab';
import ComplaintClarificationsTab from '../components/complaints/tabs/ComplaintClarificationsTab';
import ComplaintResolutionTab from '../components/complaints/tabs/ComplaintResolutionTab';
import ComplaintFeedbackTab from '../components/complaints/tabs/ComplaintFeedbackTab';
import ComplaintAppealsTab from '../components/complaints/tabs/ComplaintAppealsTab';

const API_ORIGIN =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/api\/?$/, '') ||
  (import.meta.env.PROD ? '' : 'http://localhost:8000');

const STATUS_BADGE_MAP = {
  SUBMITTED: 'bg-blue-50 text-blue-700 border-blue-200',
  ACKNOWLEDGED: 'bg-sky-50 text-sky-700 border-sky-200',
  ASSIGNED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  UNDER_REVIEW: 'bg-amber-50 text-amber-800 border-amber-200',
  IN_PROGRESS: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  AWAITING_CITIZEN_RESPONSE: 'bg-purple-50 text-purple-800 border-purple-200',
  RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CLOSED: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  REJECTED: 'bg-red-50 text-red-700 border-red-200',
};

export const ComplaintDetailPage = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const initialTab = searchParams.get('tab') || 'overview';
  const [activeTab, setActiveTab] = useState(initialTab);

  const [complaint, setComplaint] = useState(null);
  const [reminders, setReminders] = useState([]);
  const [clarifications, setClarifications] = useState([]);
  const [interimUpdates, setInterimUpdates] = useState([]);
  const [resolutionReport, setResolutionReport] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [appeals, setAppeals] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [directoryOfficers, setDirectoryOfficers] = useState([]);
  const [assignOfficerId, setAssignOfficerId] = useState('');
  const [assignOfficerReason, setAssignOfficerReason] = useState('');
  const [remarksList, setRemarksList] = useState([]);
  const [relatedAiRecords, setRelatedAiRecords] = useState([]);

  // Admin Lifecycle Quick Actions & Confirmation State
  const [adminActionDeptId, setAdminActionDeptId] = useState('');
  const [adminActionPriority, setAdminActionPriority] = useState('MEDIUM');
  const [adminActionStatus, setAdminActionStatus] = useState('');
  const [adminActionRemark, setAdminActionRemark] = useState('');
  const [newRemarkText, setNewRemarkText] = useState('');
  const [newRemarkInternal, setNewRemarkInternal] = useState(false);
  const [confirmActionModal, setConfirmActionModal] = useState(null);

  // Phase 2: Auto-Routing Recommendations, Transfers & Escalations
  const [routingRecommendations, setRoutingRecommendations] = useState([]);
  const [overrideReason, setOverrideReason] = useState('');
  const [transfers, setTransfers] = useState([]);
  const [escalations, setEscalations] = useState([]);
  const [escLevel, setEscLevel] = useState(1);
  const [escOfficerId, setEscOfficerId] = useState('');
  const [escReason, setEscReason] = useState('');

  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);
  const [busy, setBusy] = useState(false);

  // Citizen action states
  const [reminderMsg, setReminderMsg] = useState('');
  const [clarifyReplies, setClarifyReplies] = useState({});
  const [clarifyFiles, setClarifyFiles] = useState({});
  const [rating, setRating] = useState(5);
  const [issueResolved, setIssueResolved] = useState(true);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [appealReason, setAppealReason] = useState('');
  const [appealFile, setAppealFile] = useState(null);

  // Official / Admin action states
  const [reqClarifyMsg, setReqClarifyMsg] = useState('');
  const [reqClarifyDocsNote, setReqClarifyDocsNote] = useState('');
  const [reqClarifyRequiresDoc, setReqClarifyRequiresDoc] = useState(false);
  const [reqClarifyDueDate, setReqClarifyDueDate] = useState('');

  const [interimNote, setInterimNote] = useState('');
  const [delayReason, setDelayReason] = useState('');
  const [revisedDate, setRevisedDate] = useState('');

  const [transferDeptId, setTransferDeptId] = useState('');
  const [transferReason, setTransferReason] = useState('');

  const [atrInvestigation, setAtrInvestigation] = useState('');
  const [atrActionTaken, setAtrActionTaken] = useState('');
  const [atrActionsPerformed, setAtrActionsPerformed] = useState('');
  const [atrExplanation, setAtrExplanation] = useState('');
  const [atrDesignation, setAtrDesignation] = useState('');
  const [atrFile, setAtrFile] = useState(null);
  const [atrMarkResolved, setAtrMarkResolved] = useState(true);

  const [waiveAtr, setWaiveAtr] = useState(false);
  const [waiveReason, setWaiveReason] = useState('');
  const [ackNotes, setAckNotes] = useState({});

  const isStaffOrOfficial =
    user?.role && ['ADMIN', 'PANCHAYAT_STAFF', 'DEPARTMENT_OFFICIAL', 'APPELLATE_OFFICER'].includes(user.role);
  const isCitizen = user?.role === 'CITIZEN';

  const loadAll = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const comp = await complaintService.getComplaintById(id);
      setComplaint(comp);
      setAdminActionDeptId(comp.department_id ? String(comp.department_id) : '');
      setAdminActionPriority(comp.priority || 'MEDIUM');
      setAdminActionStatus(comp.status || 'SUBMITTED');
      const cid = comp.id || id;

      const [remRes, clarRes, intRes, atrRes, fbRes, deptsRes, asnRes, trfRes, escRes, rmkRes, admDetRes] = await Promise.allSettled([
        grievanceLifecycleService.getComplaintReminders(cid),
        grievanceLifecycleService.getComplaintClarifications(cid),
        grievanceLifecycleService.getInterimUpdates(cid),
        grievanceLifecycleService.getResolutionReport(cid),
        grievanceLifecycleService.getComplaintFeedback(cid),
        api.get('/departments'),
        governanceService.getComplaintAssignments(cid),
        operationsService.listTransfers(cid),
        operationsService.listComplaintEscalations(cid),
        api.get(`/complaints/${cid}/remarks`),
        isStaffOrOfficial ? adminService.getAdminComplaintDetail(cid) : Promise.resolve(null),
      ]);

      if (remRes.status === 'fulfilled') setReminders(remRes.value || []);
      if (clarRes.status === 'fulfilled') setClarifications(clarRes.value || []);
      if (intRes.status === 'fulfilled') setInterimUpdates(intRes.value || []);
      if (atrRes.status === 'fulfilled') setResolutionReport(atrRes.value || null);
      if (fbRes.status === 'fulfilled') setFeedback(fbRes.value || null);
      if (deptsRes.status === 'fulfilled') setDepartments(deptsRes.value?.data || []);
      if (asnRes.status === 'fulfilled') setAssignments(asnRes.value || []);
      if (trfRes.status === 'fulfilled') setTransfers(trfRes.value || []);
      if (escRes.status === 'fulfilled') setEscalations(escRes.value || []);
      if (rmkRes.status === 'fulfilled' && Array.isArray(rmkRes.value?.data)) setRemarksList(rmkRes.value.data);
      if (admDetRes.status === 'fulfilled' && admDetRes.value?.related_ai_records) {
        setRelatedAiRecords(admDetRes.value.related_ai_records);
      }

      if (isStaffOrOfficial) {
        const [offList, recList] = await Promise.all([
          governanceService.listOfficers({ is_active: true }).catch(() => []),
          operationsService.recommendRouting(cid).catch(() => []),
        ]);
        setDirectoryOfficers(offList || []);
        setRoutingRecommendations(recList || []);
      }

      if (isCitizen) {
        const myAppeals = await grievanceLifecycleService.getMyAppeals().catch(() => []);
        setAppeals((myAppeals || []).filter((a) => a.complaint_id === cid));
      } else if (isStaffOrOfficial) {
        const admAppeals = await grievanceLifecycleService.getAdminAppeals({}).catch(() => []);
        setAppeals((admAppeals || []).filter((a) => a.complaint_id === cid));
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.detail || 'Failed to load grievance details.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [id]);

  const showMessage = (type, text) => {
    setBanner({ type, text });
    if (type === 'success') {
      toast.success(text);
    } else if (type === 'error') {
      toast.error(text);
    } else {
      toast.info(text);
    }
  };

  const handleAssignOfficer = async (e) => {
    e.preventDefault();
    if (!assignOfficerId) {
      showMessage('error', 'Select an active officer to assign.');
      return;
    }
    setBusy(true);
    try {
      await governanceService.assignComplaintOfficer(complaint.id, Number(assignOfficerId), assignOfficerReason);
      setAssignOfficerReason('');
      setAssignOfficerId('');
      showMessage('success', 'Complaint assigned to grievance officer with audit trail.');
      await loadAll();
    } catch (err) {
      showMessage('error', err?.response?.data?.detail || 'Officer assignment failed.');
    } finally {
      setBusy(false);
    }
  };

  const executeStatusAndPriorityUpdate = async (overrideStatus) => {
    const targetStatus = overrideStatus || adminActionStatus;
    setBusy(true);
    try {
      await adminService.updateAdminComplaintStatus(complaint.id, {
        status: targetStatus,
        priority: adminActionPriority,
        department_id: adminActionDeptId ? Number(adminActionDeptId) : undefined,
        remarks: adminActionRemark.trim() || `Updated to ${targetStatus} (${adminActionPriority}) by ${user?.name || 'Admin'}`,
      });
      setAdminActionRemark('');
      setConfirmActionModal(null);
      showMessage('success', `Complaint updated cleanly (${targetStatus}).`);
      await loadAll();
    } catch (err) {
      setConfirmActionModal(null);
      showMessage('error', err?.response?.data?.detail || 'Status update rejected.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusPriorityFormSubmit = (e) => {
    e.preventDefault();
    if (['RESOLVED', 'REJECTED', 'REOPENED', 'ESCALATED', 'CLOSED'].includes(adminActionStatus)) {
      setConfirmActionModal({
        title: `Confirm ${adminActionStatus.replace(/_/g, ' ')} Action`,
        message: `Are you sure you want to transition ${complaint.complaint_number} to ${adminActionStatus.replace(/_/g, ' ')}? This change records an immutable audit event.`,
        targetStatus: adminActionStatus,
      });
      return;
    }
    executeStatusAndPriorityUpdate();
  };

  const handleAddRemark = async (e) => {
    e.preventDefault();
    if (!newRemarkText.trim()) return;
    setBusy(true);
    try {
      await adminService.addComplaintRemark(complaint.id, {
        content: newRemarkText.trim(),
        is_internal: newRemarkInternal,
        remark_type: newRemarkInternal ? 'INTERNAL_REMARK' : 'PUBLIC_RESPONSE',
      });
      setNewRemarkText('');
      showMessage('success', newRemarkInternal ? 'Internal admin remark recorded.' : 'Public response published to citizen & tracker.');
      await loadAll();
    } catch (err) {
      showMessage('error', err?.response?.data?.detail || 'Could not save remark.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendReminder = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await grievanceLifecycleService.sendReminder(complaint.id, reminderMsg || undefined);
      setReminderMsg('');
      showMessage('success', 'Reminder sent to the responsible official and administrator.');
      await loadAll();
    } catch (err) {
      showMessage('error', err?.response?.data?.detail || 'Could not send reminder.');
    } finally {
      setBusy(false);
    }
  };

  const handleAckReminder = async (reminderId) => {
    setBusy(true);
    try {
      await grievanceLifecycleService.acknowledgeReminder(reminderId, ackNotes[reminderId] || 'Acknowledged by official');
      showMessage('success', 'Reminder acknowledged.');
      await loadAll();
    } catch (err) {
      showMessage('error', err?.response?.data?.detail || 'Failed to acknowledge reminder.');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestClarification = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await grievanceLifecycleService.requestClarification(complaint.id, {
        message: reqClarifyMsg,
        requested_documents_note: reqClarifyDocsNote || undefined,
        requires_document: reqClarifyRequiresDoc,
        due_date: reqClarifyDueDate ? new Date(reqClarifyDueDate).toISOString() : null,
      });
      setReqClarifyMsg('');
      setReqClarifyDocsNote('');
      setReqClarifyRequiresDoc(false);
      setReqClarifyDueDate('');
      showMessage('success', 'Clarification requested. Status updated to Awaiting Citizen Response.');
      await loadAll();
    } catch (err) {
      showMessage('error', err?.response?.data?.detail || 'Failed to request clarification.');
    } finally {
      setBusy(false);
    }
  };

  const handleClarificationReply = async (clarificationId) => {
    const txt = (clarifyReplies[clarificationId] || '').trim();
    if (!txt) {
      showMessage('error', 'Please enter your clarification response.');
      return;
    }
    setBusy(true);
    try {
      await grievanceLifecycleService.respondToClarification(
        complaint.id,
        clarificationId,
        txt,
        clarifyFiles[clarificationId] || null
      );
      setClarifyReplies((prev) => ({ ...prev, [clarificationId]: '' }));
      setClarifyFiles((prev) => ({ ...prev, [clarificationId]: null }));
      showMessage('success', 'Clarification response submitted to the department.');
      await loadAll();
    } catch (err) {
      showMessage('error', err?.response?.data?.detail || 'Failed to submit clarification response.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddInterimUpdate = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await grievanceLifecycleService.addInterimUpdate(complaint.id, {
        update_note: interimNote,
        delay_reason: delayReason,
        revised_expected_date: revisedDate ? new Date(revisedDate).toISOString() : null,
      });
      setInterimNote('');
      setDelayReason('');
      setRevisedDate('');
      showMessage('success', 'Interim delay explanation & revised SLA timeline posted.');
      await loadAll();
    } catch (err) {
      showMessage('error', err?.response?.data?.detail || 'Failed to post interim update.');
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async (e) => {
    e.preventDefault();
    if (!transferDeptId) {
      showMessage('error', 'Select a target department.');
      return;
    }
    setBusy(true);
    try {
      await grievanceLifecycleService.transferComplaint(complaint.id, Number(transferDeptId), transferReason);
      setTransferReason('');
      showMessage('success', 'Grievance transferred to selected department with audit trail.');
      await loadAll();
    } catch (err) {
      showMessage('error', err?.response?.data?.detail || 'Transfer failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyRouting = async (rec, isOverride = false) => {
    const reasonText = isOverride
      ? overrideReason.trim() || `Manual routing override to ${rec.department_name}`
      : `Accepted rule recommendation${rec.rule_name ? ` (${rec.rule_name})` : ''}`;
    setBusy(true);
    try {
      await operationsService.applyRouting(complaint.id, {
        department_id: rec.department_id,
        officer_id: rec.officer_id || null,
        is_override: isOverride,
        reason: reasonText,
      });
      setOverrideReason('');
      showMessage('success', `Routed to ${rec.department_name}${rec.officer_name ? ` (${rec.officer_name})` : ''}.`);
      await loadAll();
    } catch (err) {
      showMessage('error', err?.response?.data?.detail || 'Could not apply routing decision.');
    } finally {
      setBusy(false);
    }
  };

  const handleManualEscalate = async (e) => {
    e.preventDefault();
    if (!escReason.trim()) {
      showMessage('error', 'Provide an escalation reason.');
      return;
    }
    setBusy(true);
    try {
      await operationsService.manualEscalate(complaint.id, {
        level: Number(escLevel),
        escalate_to_officer_id: escOfficerId ? Number(escOfficerId) : null,
        reason: escReason.trim(),
      });
      setEscReason('');
      setEscOfficerId('');
      showMessage('success', `Complaint escalated to Tier ${escLevel} with audit trail.`);
      await loadAll();
    } catch (err) {
      showMessage('error', err?.response?.data?.detail || 'Escalation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitATR = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append('investigation_details', atrInvestigation);
      formData.append('action_taken_report', atrActionTaken);
      formData.append('actions_performed', atrActionsPerformed || atrActionTaken);
      formData.append('resolution_explanation', atrExplanation || atrActionTaken);
      if (atrDesignation) formData.append('officer_designation', atrDesignation);
      formData.append('mark_resolved', String(atrMarkResolved));
      if (atrFile) formData.append('file', atrFile);

      await grievanceLifecycleService.submitResolutionReport(complaint.id, formData);
      showMessage(
        'success',
        atrMarkResolved
          ? 'Resolution Report (ATR) recorded and complaint marked Resolved.'
          : 'Resolution Report (ATR) saved.'
      );
      await loadAll();
    } catch (err) {
      showMessage('error', err?.response?.data?.detail || 'Failed to submit Resolution Report.');
    } finally {
      setBusy(false);
    }
  };

  const handleResolveStatus = async () => {
    setBusy(true);
    try {
      await complaintService.updateComplaintStatus(complaint.id, {
        status: 'RESOLVED',
        remarks: waiveAtr ? waiveReason : 'Resolved following Resolution Report submission',
        ...(waiveAtr
          ? { allow_resolution_without_report: true, exception_reason: waiveReason }
          : {}),
      });
      showMessage('success', 'Complaint marked as Resolved.');
      await loadAll();
    } catch (err) {
      showMessage('error', err?.response?.data?.detail || 'Resolution blocked: submit ATR first.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitFeedback = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await grievanceLifecycleService.submitFeedback(complaint.id, {
        rating,
        comment: feedbackComment || undefined,
        is_issue_resolved: issueResolved,
      });
      showMessage('success', 'Thank you! Your grievance satisfaction rating has been recorded.');
      await loadAll();
    } catch (err) {
      showMessage('error', err?.response?.data?.detail || 'Could not submit feedback.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitAppeal = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await grievanceLifecycleService.submitAppeal(complaint.id, appealReason, appealFile);
      setAppealReason('');
      setAppealFile(null);
      showMessage('success', `Appeal ${created.appeal_number} filed successfully.`);
      await loadAll();
    } catch (err) {
      showMessage('error', err?.response?.data?.detail || 'Failed to submit appeal.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="gis-card p-12 text-center text-xs text-[#64748B]">
        Loading full grievance dossier...
      </div>
    );
  }

  if (!complaint) {
    return (
      <div className="gis-card p-12 text-center space-y-3">
        <p className="text-sm font-bold text-[#1A202C]">Complaint record not found or access denied.</p>
        <button type="button" onClick={() => navigate(-1)} className="btn-gis-primary text-xs !py-2 !px-4">
          Go Back
        </button>
      </div>
    );
  }

  const isResolvedOrClosed = ['RESOLVED', 'CLOSED'].includes(complaint.status);
  const canAppeal = ['RESOLVED', 'CLOSED', 'REJECTED'].includes(complaint.status);
  const openClarifications = clarifications.filter((c) => c.status === 'OPEN');
  const lastReminder = reminders[0] || null;
  const isOverdue =
    complaint.expected_resolution_date &&
    !isResolvedOrClosed &&
    new Date(complaint.expected_resolution_date) < new Date();

  const tabs = [
    { id: 'overview', label: 'Timeline & Updates' },
    { id: 'reminders', label: `Reminders (${reminders.length})` },
    { id: 'clarifications', label: `Clarifications (${clarifications.length})` },
    { id: 'resolution', label: 'Resolution Report (ATR)' },
    { id: 'feedback', label: 'Feedback & Rating' },
    { id: 'appeals', label: `Appeals (${appeals.length})` },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="gis-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0047BA] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </button>

          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#64748B] hover:text-[#1A202C] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-black px-2.5 py-1 rounded bg-[#E8F0FE] text-[#0047BA]">
                {complaint.complaint_number}
              </span>
              <span
                className={`text-xs font-bold px-3 py-1 rounded-full border ${
                  STATUS_BADGE_MAP[complaint.status] || 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {complaint.status.replace(/_/g, ' ')}
              </span>
              <span className="text-xs font-semibold px-2.5 py-1 rounded bg-[#F1F5F9] text-[#475569]">
                {complaint.category}
              </span>
              <span className="text-xs font-bold px-2.5 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200">
                {complaint.priority}
              </span>
              {complaint.submission_channel && (
                <span className="text-xs font-semibold px-2.5 py-1 rounded bg-[#F1F5F9] text-[#334155]">
                  {complaint.submission_channel.replace(/_/g, ' ')}
                </span>
              )}
              {complaint.review_status && complaint.review_status !== 'CLEAR' && (
                <span className="text-xs font-bold px-2.5 py-1 rounded bg-amber-100 text-amber-900 border border-amber-300">
                  Review: {complaint.review_status.replace(/_/g, ' ')}
                </span>
              )}
            </div>

            <h1 className="text-xl sm:text-2xl font-black text-[#1A202C]">{complaint.title}</h1>
            <p className="text-xs text-[#475569] leading-relaxed whitespace-pre-wrap">{complaint.description}</p>

            <div className="flex flex-wrap items-center gap-4 text-xs text-[#64748B] pt-1">
              <span className="inline-flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-[#0047BA]" />
                {complaint.department_name || 'Unassigned'}
              </span>
              {complaint.assigned_officer_name && (
                <span className="inline-flex items-center gap-1 font-bold text-[#1A202C]">
                  <UserCheck className="w-3.5 h-3.5 text-[#0047BA]" />
                  {complaint.assigned_officer_name}
                  {complaint.assigned_officer_designation ? ` (${complaint.assigned_officer_designation})` : ''}
                </span>
              )}
              {complaint.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#0047BA]" />
                  {complaint.location}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                Submitted {new Date(complaint.created_at).toLocaleDateString()}
              </span>
              {complaint.expected_resolution_date && (
                <span
                  className={`inline-flex items-center gap-1 font-bold ${
                    isOverdue ? 'text-red-600' : 'text-[#0047BA]'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  Expected SLA: {new Date(complaint.expected_resolution_date).toLocaleDateString()}
                  {isOverdue ? ' (OVERDUE)' : ''}
                </span>
              )}
            </div>

            {complaint.file_path && (
              <div className="pt-1">
                <a
                  href={`${API_ORIGIN}${complaint.file_path}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0047BA] hover:underline"
                >
                  <Paperclip className="w-3.5 h-3.5" /> View Citizen Attachment
                </a>
              </div>
            )}
          </div>

          {isCitizen && !isResolvedOrClosed && (
            <button
              type="button"
              onClick={() => setActiveTab('reminders')}
              className="btn-gis-primary text-xs !py-2.5 !px-4 shrink-0 self-start"
            >
              <BellRing className="w-4 h-4" /> Send Reminder
            </button>
          )}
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

      {isCitizen && complaint.status === 'AWAITING_CITIZEN_RESPONSE' && openClarifications.length > 0 && (
        <div className="gis-card p-5 border-l-4 border-l-purple-600 bg-purple-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-xs font-black uppercase text-purple-900">
              Action Required: Clarification Requested by Official
            </h3>
            <p className="text-xs text-purple-950">{openClarifications[0].message}</p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('clarifications')}
            className="btn-gis-primary text-xs !py-2 !px-4 shrink-0"
          >
            Respond Now
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[#0047BA] text-white shadow-xs'
                : 'bg-white border border-[#EAEEF4] text-[#64748B] hover:text-[#1A202C]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: TIMELINE, OFFICER ASSIGNMENTS, INTERIM UPDATES & TRANSFER */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {isStaffOrOfficial && (
            <form onSubmit={handleStatusPriorityFormSubmit} className="gis-card p-6 space-y-4 border-l-4 border-l-[#6C5CE7]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black text-slate-900 dark:text-white">
                    Administrative Controls (Department, Priority &amp; Lifecycle Status)
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Valid workflow transitions enforced server-side. Sensitive state changes ask for confirmation.
                  </p>
                </div>
                {['RESOLVED', 'CLOSED', 'REJECTED'].includes(complaint.status) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setConfirmActionModal({
                        title: 'Reopen Complaint',
                        message: `Reopen ${complaint.complaint_number} from ${complaint.status} so department teams can re-investigate?`,
                        targetStatus: 'REOPENED',
                      })
                    }
                    className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Reopen Complaint
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                <div className="space-y-1">
                  <label className="font-bold block">Department</label>
                  <select
                    value={adminActionDeptId}
                    onChange={(e) => setAdminActionDeptId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E244D] px-3 py-2"
                  >
                    <option value="">Unassigned</option>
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
                    value={adminActionPriority}
                    onChange={(e) => setAdminActionPriority(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E244D] px-3 py-2"
                  >
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                    <option value="URGENT">URGENT</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold block">Status</label>
                  <select
                    value={adminActionStatus}
                    onChange={(e) => setAdminActionStatus(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E244D] px-3 py-2"
                  >
                    {[
                      'SUBMITTED',
                      'ACKNOWLEDGED',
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
                    ].map((st) => (
                      <option key={st} value={st}>
                        {st.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold block">Audit Reason / Note</label>
                  <input
                    type="text"
                    value={adminActionRemark}
                    onChange={(e) => setAdminActionRemark(e.target.value)}
                    placeholder="Reason for transition..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E244D] px-3 py-2"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('clarifications')}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Request Clarification
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('resolution')}
                  className="px-3.5 py-2 rounded-xl border border-teal-500/40 bg-teal-50 dark:bg-teal-500/10 text-teal-800 dark:text-teal-200 text-xs font-bold cursor-pointer"
                >
                  Upload Resolution Doc / ATR
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#4338CA] to-[#6C5CE7] text-white text-xs font-bold cursor-pointer"
                >
                  Apply Status &amp; Priority
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-6">
            <div className="gis-card p-6 space-y-4">
              <h2 className="text-sm font-black text-[#1A202C] dark:text-white">Official Status Timeline</h2>
              <div className="space-y-3">
                {(complaint.history || []).map((h) => (
                  <div key={h.id} className="p-3 rounded-xl bg-[#F8FAFC] border border-[#EAEEF4] space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#0047BA]">{h.new_status.replace(/_/g, ' ')}</span>
                      <span className="text-[11px] text-[#94A3B8]">{new Date(h.timestamp).toLocaleString()}</span>
                    </div>
                    <p className="text-[#475569]">{h.remarks}</p>
                    <p className="text-[11px] text-[#64748B]">By: {h.changed_by}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="gis-card p-6 space-y-4">
              <h2 className="text-sm font-black text-[#1A202C] flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#0047BA]" /> Officer Assignments &amp; History ({assignments.length})
              </h2>

              {isStaffOrOfficial && (
                <form onSubmit={handleAssignOfficer} className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#EAEEF4] space-y-2.5 text-xs">
                  <div className="font-bold text-[#1A202C]">Assign / Reassign Investigating Officer</div>
                  <select
                    required
                    value={assignOfficerId}
                    onChange={(e) => setAssignOfficerId(e.target.value)}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2"
                  >
                    <option value="">Select active officer from directory...</option>
                    {directoryOfficers.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} — {o.designation} {o.is_nodal_officer ? '(Nodal)' : ''}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    minLength={5}
                    type="text"
                    value={assignOfficerReason}
                    onChange={(e) => setAssignOfficerReason(e.target.value)}
                    placeholder="Mandatory assignment justification reason..."
                    className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2"
                  />
                  <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2 !px-4">
                    Assign Officer
                  </button>
                </form>
              )}

              {assignments.length === 0 ? (
                <p className="text-xs text-[#64748B]">No officer assignments recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {assignments.map((a) => (
                    <div key={a.id} className="p-3 rounded-xl border border-[#EAEEF4] bg-[#F8FAFC] text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#1A202C]">
                          {a.officer_name} {a.officer_designation ? `(${a.officer_designation})` : ''}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            a.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {a.is_active ? 'Current' : 'Previous'}
                        </span>
                      </div>
                      <p className="text-[#475569]">Reason: {a.assignment_reason}</p>
                      <p className="text-[11px] text-[#94A3B8]">
                        Assigned {new Date(a.assigned_at).toLocaleString()}
                        {a.assigned_by_name ? ` by ${a.assigned_by_name}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-6">
            <div className="gis-card p-6 space-y-4">
              <h2 className="text-sm font-black text-[#1A202C]">
                Interim Delay Explanations & Revised SLA ({interimUpdates.length})
              </h2>
              {interimUpdates.length === 0 ? (
                <p className="text-xs text-[#64748B]">No interim delay notices recorded yet.</p>
              ) : (
                <div className="space-y-3">
                  {interimUpdates.map((u) => (
                    <div key={u.id} className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200 space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-amber-900">Officer: {u.officer_name}</span>
                        <span className="text-[11px] text-amber-800">{new Date(u.created_at).toLocaleString()}</span>
                      </div>
                      <p className="text-[#1A202C]">{u.update_note}</p>
                      <p className="text-amber-900 font-semibold">Delay Reason: {u.delay_reason}</p>
                      {u.revised_expected_date && (
                        <p className="text-[11px] font-bold text-[#0047BA]">
                          Revised Target Date: {new Date(u.revised_expected_date).toLocaleDateString()}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {isStaffOrOfficial && (
                <form onSubmit={handleAddInterimUpdate} className="pt-3 border-t border-[#EAEEF4] space-y-3">
                  <h3 className="text-xs font-black uppercase text-[#64748B]">Post Interim Delay Update</h3>
                  <textarea
                    required
                    rows={2}
                    value={interimNote}
                    onChange={(e) => setInterimNote(e.target.value)}
                    placeholder="Interim status update for citizen..."
                    className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
                  />
                  <input
                    required
                    type="text"
                    value={delayReason}
                    onChange={(e) => setDelayReason(e.target.value)}
                    placeholder="Mandatory delay reason (e.g. awaiting pipeline spare part)..."
                    className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-[#64748B]">Revised SLA Date:</span>
                      <input
                        type="datetime-local"
                        value={revisedDate}
                        onChange={(e) => setRevisedDate(e.target.value)}
                        className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2 !px-4">
                      Post Update
                    </button>
                  </div>
                </form>
              )}
            </div>

            {isStaffOrOfficial && routingRecommendations.length > 0 && (
              <div className="gis-card p-6 space-y-3 border-l-4 border-l-[#0047BA]">
                <h2 className="text-sm font-black text-[#1A202C] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#0047BA]" /> Auto Department Routing Suggestions
                </h2>
                <div className="space-y-2">
                  {routingRecommendations.map((rec, idx) => (
                    <div
                      key={`${rec.department_id}-${idx}`}
                      className="p-3 rounded-xl border border-[#EAEEF4] bg-[#F8FAFC] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-[#1A202C]">
                          {rec.department_name}
                          {rec.officer_name ? (
                            <span className="text-[#0047BA]"> • {rec.officer_name}</span>
                          ) : null}
                        </div>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-[#0047BA]">
                          {Math.round((rec.confidence_score || 0) * 100)}% match
                        </span>
                      </div>
                      {rec.reasons?.length > 0 && (
                        <p className="text-[11px] text-[#64748B]">{rec.reasons.join(' | ')}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleApplyRouting(rec, false)}
                          className="btn-gis-primary text-[11px] !py-1.5 !px-3"
                        >
                          Accept &amp; Route
                        </button>
                        {idx > 0 && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleApplyRouting(rec, true)}
                            className="px-3 py-1.5 rounded-lg border border-[#CBD5E1] text-[11px] font-bold text-[#334155] hover:bg-white"
                          >
                            Override With Reason
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <input
                  type="text"
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Optional routing override justification (required if overriding)..."
                  className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
                />
              </div>
            )}

            {isStaffOrOfficial && (
              <form onSubmit={handleTransfer} className="gis-card p-6 space-y-3">
                <h2 className="text-sm font-black text-[#1A202C] flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-[#0047BA]" /> Transfer Complaint to Another Department
                </h2>
                <select
                  required
                  value={transferDeptId}
                  onChange={(e) => setTransferDeptId(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
                >
                  <option value="">Select destination department...</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <input
                  required
                  type="text"
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  placeholder="Mandatory transfer justification..."
                  className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
                />
                <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2 !px-4">
                  Transfer Grievance
                </button>
              </form>
            )}

            {/* Structured Transfer History */}
            {transfers.length > 0 && (
              <div className="gis-card p-6 space-y-3">
                <h2 className="text-sm font-black text-[#1A202C] flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-[#0047BA]" /> Department Transfer History ({transfers.length})
                </h2>
                <div className="space-y-2.5">
                  {transfers.map((tr) => (
                    <div key={tr.id} className="p-3 rounded-xl border border-[#EAEEF4] bg-[#F8FAFC] text-xs space-y-1">
                      <div className="flex items-center justify-between text-[#1A202C] font-bold">
                        <span>
                          {tr.from_department_name || 'Unassigned'} &rarr; {tr.to_department_name}
                        </span>
                        <span className="text-[11px] font-normal text-[#64748B]">
                          {new Date(tr.transferred_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-[#475569]">Reason: {tr.reason}</p>
                      {(tr.to_officer_name || tr.transferred_by_name) && (
                        <p className="text-[11px] text-[#64748B]">
                          {tr.to_officer_name ? `Target Officer: ${tr.to_officer_name}` : ''}
                          {tr.to_officer_name && tr.transferred_by_name ? ' • ' : ''}
                          {tr.transferred_by_name ? `By: ${tr.transferred_by_name}` : ''}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Multi-Tier Escalation History & Manual Trigger */}
            {(escalations.length > 0 || isStaffOrOfficial) && (
              <div className="gis-card p-6 space-y-3">
                <h2 className="text-sm font-black text-[#1A202C] flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-600" /> Escalation Ledger ({escalations.length})
                </h2>
                {escalations.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No SLA or manual escalations recorded on this complaint.</p>
                ) : (
                  <div className="space-y-2">
                    {escalations.map((esc) => (
                      <div key={esc.id} className="p-3 rounded-xl border border-amber-200 bg-amber-50/40 text-xs space-y-1">
                        <div className="flex items-center justify-between font-bold text-[#1A202C]">
                          <span>
                            Tier {esc.level} Escalation {esc.is_auto ? '(Auto SLA)' : '(Manual)'}
                          </span>
                          <span className="text-[11px] font-normal text-[#64748B]">
                            {new Date(esc.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-[#334155]">{esc.reason}</p>
                        {esc.escalated_to_name && (
                          <p className="text-[11px] text-amber-800">Escalated To: {esc.escalated_to_name}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {isStaffOrOfficial && (
                  <form onSubmit={handleManualEscalate} className="pt-3 border-t border-[#EAEEF4] space-y-2.5">
                    <h3 className="text-xs font-black uppercase text-[#64748B]">Trigger Manual Escalation</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={escLevel}
                        onChange={(e) => setEscLevel(Number(e.target.value))}
                        className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
                      >
                        <option value={1}>Tier 1 (Department Nodal)</option>
                        <option value={2}>Tier 2 (District / Block Authority)</option>
                        <option value={3}>Tier 3 (Apex Administration)</option>
                      </select>
                      <select
                        value={escOfficerId}
                        onChange={(e) => setEscOfficerId(e.target.value)}
                        className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
                      >
                        <option value="">Auto-resolve target officer...</option>
                        {directoryOfficers.map((off) => (
                          <option key={off.id} value={off.id}>
                            {off.name} ({off.designation})
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      required
                      type="text"
                      value={escReason}
                      onChange={(e) => setEscReason(e.target.value)}
                      placeholder="Mandatory reason for escalating..."
                      className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
                    />
                    <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2 !px-4">
                      Escalate Complaint
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Internal Remarks & Public Responses */}
            <div className="gis-card p-6 space-y-3">
              <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <MessageSquarePlus className="w-4 h-4 text-[#22B8CF]" />
                Administrative Remarks &amp; Public Responses ({remarksList.length})
              </h2>
              {remarksList.length === 0 ? (
                <p className="text-xs text-slate-500">No internal notes or public responses recorded yet.</p>
              ) : (
                <div className="space-y-2.5 max-h-60 overflow-y-auto">
                  {remarksList.map((rm) => (
                    <div
                      key={rm.id}
                      className={`p-3 rounded-xl border text-xs space-y-1 ${
                        rm.is_internal
                          ? 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30'
                          : 'bg-cyan-50/70 dark:bg-cyan-500/10 border-cyan-200 dark:border-cyan-500/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">
                          {rm.is_internal ? 'Internal Admin Remark' : 'Citizen-Visible Response'}
                        </span>
                        <span className="text-[10.5px] text-slate-500">
                          {new Date(rm.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-slate-800 dark:text-slate-200">{rm.content}</p>
                      <p className="text-[10.5px] text-slate-500">By {rm.author_name} ({rm.author_role})</p>
                    </div>
                  ))}
                </div>
              )}

              {isStaffOrOfficial && (
                <form onSubmit={handleAddRemark} className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                      <input
                        type="radio"
                        checked={!newRemarkInternal}
                        onChange={() => setNewRemarkInternal(false)}
                      />
                      <span>Public Response (Notifies Citizen)</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                      <input
                        type="radio"
                        checked={newRemarkInternal}
                        onChange={() => setNewRemarkInternal(true)}
                      />
                      <span>Internal Remark (Staff Only)</span>
                    </label>
                  </div>
                  <textarea
                    required
                    rows={2}
                    value={newRemarkText}
                    onChange={(e) => setNewRemarkText(e.target.value)}
                    placeholder={newRemarkInternal ? 'Private administrative note for staff...' : 'Official public response visible to citizen...'}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E244D] p-3"
                  />
                  <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2 !px-4">
                    <Send className="w-3.5 h-3.5" /> Save Remark
                  </button>
                </form>
              )}
            </div>

            {isStaffOrOfficial && relatedAiRecords.length > 0 && (
              <div className="gis-card p-6 space-y-3 border-l-4 border-l-[#22B8CF]">
                <h2 className="text-sm font-black flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#6C5CE7]" /> Related AI Verification Traces ({relatedAiRecords.length})
                </h2>
                <div className="space-y-2 text-xs">
                  {relatedAiRecords.map((ai) => (
                    <div key={ai.response_id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#1E244D]/60 border border-slate-200 dark:border-slate-700 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#4338CA] dark:text-[#22B8CF]">{ai.decision} · {Math.round((ai.confidence || 0) * 100)}% conf</span>
                        <Link to="/admin/ai-monitoring?tab=verification" className="text-[11px] font-bold hover:underline">
                          Open Verifier →
                        </Link>
                      </div>
                      <p className="font-semibold line-clamp-1">{ai.question}</p>
                      <p className="text-slate-600 dark:text-slate-300 line-clamp-2">{ai.answer}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        </div>
      )}

      {/* TAB 2: REMINDERS */}
      {activeTab === 'reminders' && (
        <ComplaintRemindersTab
          reminders={reminders}
          lastReminder={lastReminder}
          isCitizen={isCitizen}
          isResolvedOrClosed={isResolvedOrClosed}
          isStaffOrOfficial={isStaffOrOfficial}
          reminderMsg={reminderMsg}
          setReminderMsg={setReminderMsg}
          busy={busy}
          handleSendReminder={handleSendReminder}
          ackNotes={ackNotes}
          setAckNotes={setAckNotes}
          handleAckReminder={handleAckReminder}
        />
      )}

      {/* TAB 3: CLARIFICATIONS */}
      {activeTab === 'clarifications' && (
        <ComplaintClarificationsTab
          clarifications={clarifications}
          isStaffOrOfficial={isStaffOrOfficial}
          isCitizen={isCitizen}
          reqClarifyMsg={reqClarifyMsg}
          setReqClarifyMsg={setReqClarifyMsg}
          reqClarifyDocsNote={reqClarifyDocsNote}
          setReqClarifyDocsNote={setReqClarifyDocsNote}
          reqClarifyDueDate={reqClarifyDueDate}
          setReqClarifyDueDate={setReqClarifyDueDate}
          reqClarifyRequiresDoc={reqClarifyRequiresDoc}
          setReqClarifyRequiresDoc={setReqClarifyRequiresDoc}
          busy={busy}
          handleRequestClarification={handleRequestClarification}
          clarifyReplies={clarifyReplies}
          setClarifyReplies={setClarifyReplies}
          clarifyFiles={clarifyFiles}
          setClarifyFiles={setClarifyFiles}
          handleClarificationReply={handleClarificationReply}
          apiOrigin={API_ORIGIN}
        />
      )}

      {/* TAB 4: RESOLUTION REPORT (ATR) */}
      {activeTab === 'resolution' && (
        <ComplaintResolutionTab
          resolutionReport={resolutionReport}
          complaint={complaint}
          isStaffOrOfficial={isStaffOrOfficial}
          isResolvedOrClosed={isResolvedOrClosed}
          user={user}
          atrDesignation={atrDesignation}
          setAtrDesignation={setAtrDesignation}
          atrFile={atrFile}
          setAtrFile={setAtrFile}
          atrInvestigation={atrInvestigation}
          setAtrInvestigation={setAtrInvestigation}
          atrActionTaken={atrActionTaken}
          setAtrActionTaken={setAtrActionTaken}
          atrActionsPerformed={atrActionsPerformed}
          setAtrActionsPerformed={setAtrActionsPerformed}
          atrExplanation={atrExplanation}
          setAtrExplanation={setAtrExplanation}
          atrMarkResolved={atrMarkResolved}
          setAtrMarkResolved={setAtrMarkResolved}
          waiveAtr={waiveAtr}
          setWaiveAtr={setWaiveAtr}
          waiveReason={waiveReason}
          setWaiveReason={setWaiveReason}
          busy={busy}
          handleSubmitATR={handleSubmitATR}
          handleResolveStatus={handleResolveStatus}
          apiOrigin={API_ORIGIN}
        />
      )}

      {/* TAB 5: GRIEVANCE FEEDBACK */}
      {activeTab === 'feedback' && (
        <ComplaintFeedbackTab
          feedback={feedback}
          isResolvedOrClosed={isResolvedOrClosed}
          isCitizen={isCitizen}
          rating={rating}
          setRating={setRating}
          issueResolved={issueResolved}
          setIssueResolved={setIssueResolved}
          feedbackComment={feedbackComment}
          setFeedbackComment={setFeedbackComment}
          busy={busy}
          handleSubmitFeedback={handleSubmitFeedback}
        />
      )}

      {/* TAB 6: APPEALS */}
      {activeTab === 'appeals' && (
        <ComplaintAppealsTab
          appeals={appeals}
          canAppeal={canAppeal}
          isCitizen={isCitizen}
          appealReason={appealReason}
          setAppealReason={setAppealReason}
          appealFile={appealFile}
          setAppealFile={setAppealFile}
          busy={busy}
          handleSubmitAppeal={handleSubmitAppeal}
        />
      )}

      {/* Confirmation Dialog for Sensitive Status Transitions */}
      {confirmActionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-[#171B3A] rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-6 space-y-4">
            <h3 className="text-base font-black text-slate-900 dark:text-white">{confirmActionModal.title}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{confirmActionModal.message}</p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmActionModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => executeStatusAndPriorityUpdate(confirmActionModal.targetStatus)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#4338CA] to-[#6C5CE7] text-white text-xs font-bold cursor-pointer"
              >
                {busy ? 'Applying...' : 'Confirm & Apply'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ComplaintDetailPage;
