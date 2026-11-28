import api from './api';
import { Complaint } from '../types';

export interface OfficerItem {
  id: number;
  user_id?: number;
  department_id?: number;
  department_name?: string;
  village_id?: number;
  village_name?: string;
  name: string;
  designation: string;
  responsibilities?: string;
  jurisdiction?: string;
  phone?: string;
  email: string;
  is_nodal_officer: boolean;
  is_active: boolean;
  active_complaint_count: number;
  resolved_complaint_count: number;
  is_appellate_authority: boolean;
  created_at: string;
  updated_at: string;
}

export interface OfficerAssignmentItem {
  id: number;
  complaint_id: number;
  complaint_number?: string;
  officer_id: number;
  officer_name?: string;
  officer_designation?: string;
  department_name?: string;
  assigned_by_id?: number;
  assigned_by_name?: string;
  assignment_reason: string;
  is_active: boolean;
  assigned_at: string;
  unassigned_at?: string;
}

export interface AppellateAuthorityItem {
  id: number;
  officer_id: number;
  user_id?: number;
  officer_name?: string;
  officer_designation?: string;
  officer_email?: string;
  officer_phone?: string;
  department_id?: number;
  department_name?: string;
  authority_level: number;
  jurisdiction?: string;
  is_active: boolean;
  designated_by_id?: number;
  created_at: string;
  updated_at: string;
}

export interface AppealReviewItem {
  id: number;
  appeal_id: number;
  reviewer_user_id?: number;
  reviewer_officer_id?: number;
  reviewer_name?: string;
  reviewer_designation?: string;
  decision: string;
  explanation: string;
  conflict_checked: boolean;
  conflict_override: boolean;
  conflict_override_reason?: string;
  reviewed_at: string;
}

export interface EligibleAppellateOfficer {
  id: number;
  officer_id?: number | null;
  name: string;
  email: string;
  role: string;
  has_conflict: boolean;
}

export const governanceService = {
  // Officer Directory & Nodal Officers
  listOfficers: async (params?: {
    search?: string;
    department_id?: number;
    is_nodal_officer?: boolean;
    is_active?: boolean;
  }): Promise<OfficerItem[]> => {
    const res = await api.get<OfficerItem[]>('/admin/officers', { params });
    return res.data;
  },

  createOfficer: async (payload: {
    name: string;
    designation: string;
    email: string;
    department_id?: number | null;
    village_id?: number | null;
    responsibilities?: string;
    jurisdiction?: string;
    phone?: string;
    is_nodal_officer?: boolean;
    is_active?: boolean;
    create_user_account?: boolean;
    user_role?: string;
    initial_password?: string;
  }): Promise<OfficerItem> => {
    const res = await api.post<OfficerItem>('/admin/officers', payload);
    return res.data;
  },

  updateOfficer: async (
    officerId: number,
    payload: {
      name?: string;
      designation?: string;
      department_id?: number | null;
      responsibilities?: string;
      jurisdiction?: string;
      phone?: string;
      is_nodal_officer?: boolean;
      is_active?: boolean;
    }
  ): Promise<OfficerItem> => {
    const res = await api.patch<OfficerItem>(`/admin/officers/${officerId}`, payload);
    return res.data;
  },

  setOfficerStatus: async (
    officerId: number,
    isActive: boolean,
    reason?: string
  ): Promise<OfficerItem> => {
    const res = await api.patch<OfficerItem>(`/admin/officers/${officerId}/status`, {
      is_active: isActive,
      reason,
    });
    return res.data;
  },

  reassignOfficerComplaints: async (
    officerId: number,
    targetOfficerId: number,
    reason: string
  ): Promise<{ reassigned_count: number; from_officer_id: number; to_officer_id: number }> => {
    const res = await api.post(`/admin/officers/${officerId}/reassign-complaints`, {
      target_officer_id: targetOfficerId,
      reason,
    });
    return res.data;
  },

  // Complaint Officer Assignment & History
  assignComplaintOfficer: async (
    complaintId: string | number,
    officerId: number,
    reason: string
  ): Promise<Complaint> => {
    const res = await api.post<Complaint>(`/admin/complaints/${complaintId}/assign-officer`, {
      officer_id: officerId,
      reason,
    });
    return res.data;
  },

  getComplaintAssignments: async (complaintId: string | number): Promise<OfficerAssignmentItem[]> => {
    const res = await api.get<OfficerAssignmentItem[]>(`/complaints/${complaintId}/assignments`);
    return res.data;
  },

  // Appellate Authorities
  listAppellateAuthorities: async (params?: {
    department_id?: number;
    authority_level?: number;
    is_active?: boolean;
  }): Promise<AppellateAuthorityItem[]> => {
    const res = await api.get<AppellateAuthorityItem[]>('/admin/appellate-authorities', { params });
    return res.data;
  },

  createAppellateAuthority: async (payload: {
    officer_id: number;
    department_id?: number | null;
    authority_level: number;
    jurisdiction?: string;
    is_active?: boolean;
  }): Promise<AppellateAuthorityItem> => {
    const res = await api.post<AppellateAuthorityItem>('/admin/appellate-authorities', payload);
    return res.data;
  },

  updateAppellateAuthority: async (
    authorityId: number,
    payload: {
      department_id?: number | null;
      authority_level?: number;
      jurisdiction?: string;
      is_active?: boolean;
    }
  ): Promise<AppellateAuthorityItem> => {
    const res = await api.patch<AppellateAuthorityItem>(`/admin/appellate-authorities/${authorityId}`, payload);
    return res.data;
  },

  listAppealReviews: async (appealId: string | number): Promise<AppealReviewItem[]> => {
    const res = await api.get<AppealReviewItem[]>(`/appeals/${appealId}/reviews`);
    return res.data;
  },

  getEligibleAppellateOfficers: async (complaintId?: number): Promise<EligibleAppellateOfficer[]> => {
    const res = await api.get<EligibleAppellateOfficer[]>('/admin/appeals/officers', {
      params: complaintId ? { complaint_id: complaintId } : undefined,
    });
    return res.data;
  },
};

export default governanceService;
