import api from './api';
import { Complaint } from '../types';
import { NotificationItem, NotificationListResponse, NotificationUnreadCount } from './adminService';

export interface ReminderItem {
  id: number;
  complaint_id: number;
  complaint_number?: string;
  citizen_id: number;
  citizen_name?: string;
  department_name?: string;
  officer_name?: string;
  message?: string;
  reminder_number: number;
  status: 'PENDING' | 'ACKNOWLEDGED' | string;
  acknowledged_by_id?: number;
  acknowledged_at?: string;
  acknowledgement_note?: string;
  created_at: string;
}

export interface ClarificationResponseItem {
  id: number;
  clarification_id: number;
  citizen_id: number;
  citizen_name?: string;
  response_text: string;
  attachment_path?: string;
  attachment_name?: string;
  created_at: string;
}

export interface ClarificationItem {
  id: number;
  complaint_id: number;
  complaint_number?: string;
  requested_by_id?: number;
  requested_by_name?: string;
  message: string;
  requested_documents_note?: string;
  requires_document: boolean;
  due_date?: string;
  status: 'OPEN' | 'RESPONDED' | 'CLOSED' | string;
  created_at: string;
  resolved_at?: string;
  responses: ClarificationResponseItem[];
}

export interface GrievanceFeedbackItem {
  id: number;
  complaint_id: number;
  complaint_number?: string;
  complaint_title?: string;
  citizen_id: number;
  citizen_name?: string;
  department_id?: number;
  department_name?: string;
  rating: number;
  comment?: string;
  is_issue_resolved: boolean;
  flagged_negative: boolean;
  reviewed_by_id?: number;
  admin_review_note?: string;
  reviewed_at?: string;
  created_at: string;
}

export interface DepartmentSatisfactionStat {
  department_id?: number;
  department_name: string;
  total_ratings: number;
  average_rating: number;
  resolved_yes_percentage: number;
  negative_count: number;
}

export interface GrievanceFeedbackStats {
  total_feedback: number;
  average_rating: number;
  resolved_yes_count: number;
  negative_feedback_count: number;
  by_department: DepartmentSatisfactionStat[];
}

export interface ResolutionReportItem {
  id: number;
  complaint_id: number;
  complaint_number?: string;
  department_id?: number;
  department_name?: string;
  submitted_by_id?: number;
  officer_name: string;
  officer_designation: string;
  investigation_details: string;
  action_taken_report: string;
  actions_performed: string;
  resolution_explanation: string;
  supporting_doc_path?: string;
  supporting_doc_name?: string;
  resolution_date: string;
  is_exception_waiver: boolean;
  exception_reason?: string;
  created_at: string;
}

export interface AppealStatusHistoryItem {
  id: number;
  appeal_id: number;
  old_status?: string;
  new_status: string;
  changed_by_name: string;
  remarks?: string;
  created_at: string;
}

export interface AppealItem {
  id: number;
  appeal_number: string;
  complaint_id: number;
  complaint_number?: string;
  complaint_title?: string;
  complaint_status?: string;
  citizen_id: number;
  citizen_name?: string;
  resolution_report_id?: number;
  department_id?: number;
  department_name?: string;
  assigned_officer_id?: number;
  assigned_officer_name?: string;
  reason: string;
  supporting_doc_path?: string;
  supporting_doc_name?: string;
  status: 'SUBMITTED' | 'UNDER_REVIEW' | 'AWAITING_CITIZEN_RESPONSE' | 'APPROVED' | 'REJECTED' | string;
  additional_info_request?: string;
  decision_reason?: string;
  decided_by_id?: number;
  decided_at?: string;
  created_at: string;
  updated_at: string;
  history: AppealStatusHistoryItem[];
  resolution_report?: ResolutionReportItem;
}

export interface InterimUpdateItem {
  id: number;
  complaint_id: number;
  complaint_number?: string;
  updated_by_id?: number;
  officer_name: string;
  update_note: string;
  delay_reason: string;
  revised_expected_date?: string;
  is_delay_alert: boolean;
  created_at: string;
}

export interface SLAPolicyItem {
  id: number;
  category: string;
  sla_hours: number;
  reminder_cooldown_hours: number;
  max_reminders: number;
  updated_at: string;
}

export interface DeliveryLogItem {
  id: number;
  notification_id: string;
  channel: string;
  recipient_address?: string;
  provider?: string;
  status: string;
  retry_count: number;
  error_message?: string;
  last_attempt_at?: string;
  delivered_at?: string;
  created_at: string;
}

export const grievanceLifecycleService = {
  // Feature 1: Reminders
  sendReminder: async (complaintId: string | number, message?: string): Promise<ReminderItem> => {
    const res = await api.post<ReminderItem>(`/complaints/${complaintId}/reminders`, { message });
    return res.data;
  },
  getComplaintReminders: async (complaintId: string | number): Promise<ReminderItem[]> => {
    const res = await api.get<ReminderItem[]>(`/complaints/${complaintId}/reminders`);
    return res.data;
  },
  getAdminReminders: async (statusFilter?: string): Promise<ReminderItem[]> => {
    const res = await api.get<ReminderItem[]>('/admin/reminders', {
      params: statusFilter ? { status_filter: statusFilter } : undefined,
    });
    return res.data;
  },
  acknowledgeReminder: async (reminderId: number, note?: string): Promise<ReminderItem> => {
    const res = await api.patch<ReminderItem>(`/admin/reminders/${reminderId}/acknowledge`, {
      acknowledgement_note: note,
    });
    return res.data;
  },

  // Feature 2: Clarifications
  requestClarification: async (
    complaintId: string | number,
    payload: {
      message: string;
      requested_documents_note?: string;
      requires_document?: boolean;
      due_date?: string | null;
    }
  ): Promise<ClarificationItem> => {
    const res = await api.post<ClarificationItem>(`/admin/complaints/${complaintId}/clarifications`, payload);
    return res.data;
  },
  getComplaintClarifications: async (complaintId: string | number): Promise<ClarificationItem[]> => {
    const res = await api.get<ClarificationItem[]>(`/complaints/${complaintId}/clarifications`);
    return res.data;
  },
  respondToClarification: async (
    complaintId: string | number,
    clarificationId: number,
    responseText: string,
    file?: File | null
  ): Promise<ClarificationItem> => {
    const formData = new FormData();
    formData.append('response_text', responseText);
    if (file) formData.append('file', file);
    const res = await api.post<ClarificationItem>(
      `/complaints/${complaintId}/clarifications/${clarificationId}/respond`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } }
    );
    return res.data;
  },

  // Feature 3: Grievance Feedback & Rating (strictly separate from AI Feedback)
  submitFeedback: async (
    complaintId: string | number,
    payload: { rating: number; comment?: string; is_issue_resolved: boolean }
  ): Promise<GrievanceFeedbackItem> => {
    const res = await api.post<GrievanceFeedbackItem>(`/complaints/${complaintId}/feedback`, payload);
    return res.data;
  },
  getComplaintFeedback: async (complaintId: string | number): Promise<GrievanceFeedbackItem | null> => {
    const res = await api.get<GrievanceFeedbackItem | null>(`/complaints/${complaintId}/feedback`);
    return res.data;
  },
  getMyFeedbackHistory: async (): Promise<GrievanceFeedbackItem[]> => {
    const res = await api.get<GrievanceFeedbackItem[]>('/feedback/my-grievances');
    return res.data;
  },
  getAdminComplaintFeedback: async (params?: {
    department_id?: number;
    negative_only?: boolean;
    date_from?: string;
    date_to?: string;
  }): Promise<GrievanceFeedbackItem[]> => {
    const res = await api.get<GrievanceFeedbackItem[]>('/admin/complaint-feedback', { params });
    return res.data;
  },
  getAdminComplaintFeedbackStats: async (params?: {
    department_id?: number;
    date_from?: string;
    date_to?: string;
  }): Promise<GrievanceFeedbackStats> => {
    const res = await api.get<GrievanceFeedbackStats>('/admin/complaint-feedback/stats', { params });
    return res.data;
  },
  reviewComplaintFeedback: async (
    feedbackId: number,
    adminReviewNote: string
  ): Promise<GrievanceFeedbackItem> => {
    const res = await api.patch<GrievanceFeedbackItem>(
      `/admin/complaint-feedback/${feedbackId}/review`,
      { admin_review_note: adminReviewNote }
    );
    return res.data;
  },

  // Features 4 & 5: Appeals & Appeal Tracking
  submitAppeal: async (
    complaintId: string | number,
    reason: string,
    file?: File | null
  ): Promise<AppealItem> => {
    const formData = new FormData();
    formData.append('reason', reason);
    if (file) formData.append('file', file);
    const res = await api.post<AppealItem>(`/complaints/${complaintId}/appeals`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },
  getMyAppeals: async (): Promise<AppealItem[]> => {
    const res = await api.get<AppealItem[]>('/appeals/my');
    return res.data;
  },
  getAppealById: async (appealId: string | number): Promise<AppealItem> => {
    const res = await api.get<AppealItem>(`/appeals/${appealId}`);
    return res.data;
  },
  respondToAppealInfoRequest: async (
    appealId: string | number,
    responseText: string,
    file?: File | null
  ): Promise<AppealItem> => {
    const formData = new FormData();
    formData.append('response_text', responseText);
    if (file) formData.append('file', file);
    const res = await api.post<AppealItem>(`/appeals/${appealId}/respond`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },
  getAdminAppeals: async (params?: {
    status_filter?: string;
    department_id?: number;
    assigned_officer_id?: number;
    date_from?: string;
    date_to?: string;
    search?: string;
  }): Promise<AppealItem[]> => {
    const res = await api.get<AppealItem[]>('/admin/appeals', { params });
    return res.data;
  },
  getAppellateOfficers: async (): Promise<Array<{ id: number; name: string; email: string; role: string }>> => {
    const res = await api.get('/admin/appeals/officers');
    return res.data;
  },
  assignAppealOfficer: async (
    appealId: number,
    assignedOfficerId: number,
    remarks?: string
  ): Promise<AppealItem> => {
    const res = await api.patch<AppealItem>(`/admin/appeals/${appealId}/assign`, {
      assigned_officer_id: assignedOfficerId,
      remarks,
    });
    return res.data;
  },
  updateAppealStatus: async (
    appealId: number,
    payload: { status: string; decision_reason: string; additional_info_request?: string }
  ): Promise<AppealItem> => {
    const res = await api.patch<AppealItem>(`/admin/appeals/${appealId}/status`, payload);
    return res.data;
  },

  // Feature 6: Resolution Report (ATR)
  submitResolutionReport: async (
    complaintId: string | number,
    formData: FormData
  ): Promise<ResolutionReportItem> => {
    const res = await api.post<ResolutionReportItem>(
      `/admin/complaints/${complaintId}/resolution-report`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } }
    );
    return res.data;
  },
  getResolutionReport: async (complaintId: string | number): Promise<ResolutionReportItem | null> => {
    const res = await api.get<ResolutionReportItem | null>(`/complaints/${complaintId}/resolution-report`);
    return res.data;
  },
  getResolutionReports: async (complaintId: string | number): Promise<ResolutionReportItem[]> => {
    const res = await api.get<ResolutionReportItem[]>(`/complaints/${complaintId}/resolution-reports`);
    return res.data;
  },

  // Feature 7: Interim Updates, Transfers, SLA Policies
  addInterimUpdate: async (
    complaintId: string | number,
    payload: { update_note: string; delay_reason: string; revised_expected_date?: string | null }
  ): Promise<InterimUpdateItem> => {
    const res = await api.post<InterimUpdateItem>(`/admin/complaints/${complaintId}/interim-updates`, payload);
    return res.data;
  },
  getInterimUpdates: async (complaintId: string | number): Promise<InterimUpdateItem[]> => {
    const res = await api.get<InterimUpdateItem[]>(`/complaints/${complaintId}/interim-updates`);
    return res.data;
  },
  transferComplaint: async (
    complaintId: string | number,
    targetDepartmentId: number,
    reason: string
  ): Promise<Complaint> => {
    const res = await api.post<Complaint>(`/admin/complaints/${complaintId}/transfer`, {
      target_department_id: targetDepartmentId,
      reason,
    });
    return res.data;
  },
  getSLAPolicies: async (): Promise<SLAPolicyItem[]> => {
    const res = await api.get<SLAPolicyItem[]>('/admin/sla-policies');
    return res.data;
  },
  upsertSLAPolicy: async (payload: {
    category: string;
    sla_hours: number;
    reminder_cooldown_hours: number;
    max_reminders: number;
  }): Promise<SLAPolicyItem> => {
    const res = await api.put<SLAPolicyItem>('/admin/sla-policies', payload);
    return res.data;
  },

  // Feature 8: User Notifications Inbox & Delivery Logs
  getMyNotifications: async (params?: {
    unread_only?: boolean;
  }): Promise<NotificationItem[]> => {
    const res = await api.get<NotificationItem[]>('/notifications', { params });
    return res.data;
  },
  getMyUnreadCount: async (): Promise<NotificationUnreadCount> => {
    const res = await api.get<NotificationUnreadCount>('/notifications/unread-count');
    return res.data;
  },
  markMyNotificationRead: async (notifId: string): Promise<NotificationItem> => {
    const res = await api.patch<NotificationItem>(`/notifications/${encodeURIComponent(notifId)}/read`);
    return res.data;
  },
  markAllMyNotificationsRead: async (): Promise<{ marked_read: number }> => {
    const res = await api.patch<{ marked_read: number }>('/notifications/mark-all-read');
    return res.data;
  },
  getDeliveryLogs: async (params?: {
    status_filter?: string;
    channel?: string;
    limit?: number;
  }): Promise<DeliveryLogItem[]> => {
    const res = await api.get<DeliveryLogItem[]>('/admin/notifications/delivery-logs', { params });
    return res.data;
  },
  retryDeliveryLog: async (logId: number): Promise<DeliveryLogItem> => {
    const res = await api.post<DeliveryLogItem>(`/admin/notifications/delivery-logs/${logId}/retry`);
    return res.data;
  },
  updateProfile: async (payload: { name?: string; phone?: string }): Promise<Record<string, any>> => {
    const res = await api.patch('/auth/me', payload);
    return res.data;
  },
};

export default grievanceLifecycleService;
