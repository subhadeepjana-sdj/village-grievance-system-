import api from './api';
import { Complaint } from '../types';

export interface RoutingRuleItem {
  id: number;
  name: string;
  category?: string;
  keywords: string[];
  location_pattern?: string;
  target_department_id: number;
  target_department_name?: string;
  target_officer_id?: number;
  target_officer_name?: string;
  priority_weight: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface RoutingRecommendation {
  department_id: number;
  department_name: string;
  officer_id?: number;
  officer_name?: string;
  rule_id?: number;
  rule_name?: string;
  confidence_score: number;
  reasons: string[];
}

export interface ComplaintTransferItem {
  id: number;
  complaint_id: number;
  complaint_number?: string;
  from_department_id?: number;
  from_department_name?: string;
  to_department_id: number;
  to_department_name?: string;
  from_officer_id?: number;
  from_officer_name?: string;
  to_officer_id?: number;
  to_officer_name?: string;
  transferred_by_id?: number;
  transferred_by_name?: string;
  reason: string;
  transferred_at: string;
}

export interface EscalationRuleItem {
  id: number;
  name: string;
  category: string;
  level: number;
  trigger_after_hours: number;
  target_role: string;
  target_officer_id?: number;
  target_officer_name?: string;
  notify_citizen: boolean;
  is_active: boolean;
  created_at: string;
}

export interface ComplaintEscalationItem {
  id: number;
  complaint_id: number;
  complaint_number?: string;
  complaint_title?: string;
  rule_id?: number;
  rule_name?: string;
  level: number;
  escalated_from_id?: number;
  escalated_from_name?: string;
  escalated_to_id?: number;
  escalated_to_name?: string;
  reason: string;
  is_auto: boolean;
  resolved_at?: string;
  created_at: string;
}

export interface BackgroundJobRunItem {
  id: number;
  job_name: string;
  run_key?: string;
  status: string;
  processed_count: number;
  details_json?: string;
  started_at: string;
  completed_at?: string;
  error_message?: string;
}

export const operationsService = {
  listRoutingRules: async (): Promise<RoutingRuleItem[]> => {
    const res = await api.get<RoutingRuleItem[]>('/admin/routing-rules');
    return res.data;
  },
  createRoutingRule: async (payload: {
    name: string;
    category?: string;
    keywords: string[];
    location_pattern?: string;
    target_department_id: number;
    target_officer_id?: number | null;
    priority_weight?: number;
  }): Promise<RoutingRuleItem> => {
    const res = await api.post<RoutingRuleItem>('/admin/routing-rules', payload);
    return res.data;
  },
  recommendRouting: async (complaintId: string | number): Promise<RoutingRecommendation[]> => {
    const res = await api.get<RoutingRecommendation[]>(`/admin/complaints/${complaintId}/recommend-routing`);
    return res.data;
  },
  applyRouting: async (
    complaintId: string | number,
    payload: { department_id: number; officer_id?: number | null; is_override?: boolean; reason: string }
  ): Promise<Complaint> => {
    const res = await api.post<Complaint>(`/admin/complaints/${complaintId}/apply-routing`, payload);
    return res.data;
  },

  listTransfers: async (complaintId: string | number): Promise<ComplaintTransferItem[]> => {
    const res = await api.get<ComplaintTransferItem[]>(`/complaints/${complaintId}/transfers`);
    return res.data;
  },

  listEscalationRules: async (): Promise<EscalationRuleItem[]> => {
    const res = await api.get<EscalationRuleItem[]>('/admin/escalation-rules');
    return res.data;
  },
  createEscalationRule: async (payload: {
    name: string;
    category: string;
    level: number;
    trigger_after_hours: number;
    target_role: string;
    target_officer_id?: number | null;
    notify_citizen?: boolean;
  }): Promise<EscalationRuleItem> => {
    const res = await api.post<EscalationRuleItem>('/admin/escalation-rules', payload);
    return res.data;
  },
  listAllEscalations: async (level?: number): Promise<ComplaintEscalationItem[]> => {
    const res = await api.get<ComplaintEscalationItem[]>('/admin/escalations', {
      params: level ? { level } : undefined,
    });
    return res.data;
  },
  listComplaintEscalations: async (complaintId: string | number): Promise<ComplaintEscalationItem[]> => {
    const res = await api.get<ComplaintEscalationItem[]>(`/complaints/${complaintId}/escalations`);
    return res.data;
  },
  manualEscalate: async (
    complaintId: string | number,
    payload: { level: number; escalate_to_officer_id?: number | null; reason: string }
  ): Promise<ComplaintEscalationItem> => {
    const res = await api.post<ComplaintEscalationItem>(`/admin/complaints/${complaintId}/escalate`, payload);
    return res.data;
  },
  runEscalationSweep: async (): Promise<{
    job_run_id: number;
    evaluated_complaints: number;
    reminders_emitted: number;
    escalations_created: number;
  }> => {
    const res = await api.post('/admin/escalations/run-sweep');
    return res.data;
  },
  listJobRuns: async (): Promise<BackgroundJobRunItem[]> => {
    const res = await api.get<BackgroundJobRunItem[]>('/admin/system/job-runs');
    return res.data;
  },
};

export default operationsService;
