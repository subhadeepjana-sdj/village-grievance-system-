import api from './api';

export interface PublicStatisticsResponse {
  total_received: number;
  resolved_count: number;
  closed_count: number;
  rejected_count: number;
  pending_count: number;
  disposal_rate_pct: number;
  avg_resolution_hours?: number | null;
  appeal_total: number;
  appeal_resolved: number;
  appeal_open: number;
  feedback_count: number;
  avg_satisfaction_rating?: number | null;
  department_breakdown: Array<{
    department_name: string;
    received: number;
    pending: number;
    disposed: number;
    rejected: number;
    disposal_rate_pct: number;
  }>;
  category_breakdown: Array<{
    category: string;
    total: number;
    pending: number;
    disposed: number;
  }>;
  formula_notes: Record<string, string>;
  generated_at: string;
}

export interface PendingAgeAnalysisResponse {
  summary: {
    bucket_0_30_days: number;
    bucket_31_60_days: number;
    bucket_gt_60_days: number;
    total_open: number;
    overdue_sla_count: number;
  };
  by_department: Array<{
    department_id?: number;
    department_name: string;
    bucket_0_30_days: number;
    bucket_31_60_days: number;
    bucket_gt_60_days: number;
    total_open: number;
    overdue_sla_count: number;
  }>;
  oldest_open: Array<{
    complaint_id: number;
    complaint_number: string;
    category: string;
    department_name: string;
    status: string;
    age_days: number;
    is_overdue: boolean;
  }>;
  formula_notes: Record<string, string>;
}

export interface OfficerPerformanceResponse {
  officers: Array<{
    officer_id: number;
    officer_name: string;
    designation: string;
    department_id?: number;
    department_name?: string;
    jurisdiction?: string;
    is_nodal_officer: boolean;
    is_active: boolean;
    assigned_count: number;
    resolved_count: number;
    pending_count: number;
    overdue_count: number;
    resolution_rate_pct: number;
    avg_resolution_hours?: number | null;
    feedback_count: number;
    avg_citizen_rating?: number | null;
    escalations_against: number;
  }>;
  formula_notes: Record<string, string>;
  generated_at: string;
}

export const analyticsService = {
  getPublicStatistics: async (): Promise<PublicStatisticsResponse> => {
    const res = await api.get<PublicStatisticsResponse>('/public/statistics');
    return res.data;
  },
  getPendingAgeAnalysis: async (params?: {
    department_id?: number;
    date_from?: string;
    date_to?: string;
  }): Promise<PendingAgeAnalysisResponse> => {
    const res = await api.get<PendingAgeAnalysisResponse>('/admin/analytics/pending-age', { params });
    return res.data;
  },
  getOfficerPerformance: async (params?: {
    department_id?: number;
    date_from?: string;
    date_to?: string;
  }): Promise<OfficerPerformanceResponse> => {
    const res = await api.get<OfficerPerformanceResponse>('/admin/analytics/officer-performance', { params });
    return res.data;
  },
  getReportsSummary: async (params?: {
    date_from?: string;
    date_to?: string;
    department_id?: number;
    village_id?: number;
    category?: string;
  }) => {
    const res = await api.get('/admin/reports/summary', { params });
    return res.data;
  },
  getReportsDepartments: async (params?: {
    date_from?: string;
    date_to?: string;
    department_id?: number;
    village_id?: number;
    category?: string;
  }) => {
    const res = await api.get('/admin/reports/departments', { params });
    return res.data;
  },
  getReportsTrends: async (params?: {
    date_from?: string;
    date_to?: string;
    department_id?: number;
    village_id?: number;
    category?: string;
  }) => {
    const res = await api.get('/admin/reports/trends', { params });
    return res.data;
  },
  exportReportsJson: async (params?: {
    date_from?: string;
    date_to?: string;
    department_id?: number;
    village_id?: number;
    category?: string;
  }) => {
    const res = await api.get('/admin/reports/export', { params: { ...params, format: 'json' } });
    return res.data;
  },
};

export default analyticsService;
