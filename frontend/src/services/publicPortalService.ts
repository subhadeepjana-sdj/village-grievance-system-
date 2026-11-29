import api from './api';

export interface FAQItem {
  id: number;
  category: string;
  question: string;
  answer: string;
  question_en: string;
  question_hi?: string;
  question_or?: string;
  answer_en: string;
  answer_hi?: string;
  answer_or?: string;
  sort_order: number;
  is_active: boolean;
}

export interface PublicContactItem {
  id: number;
  office_name: string;
  role_title: string;
  department_id?: number;
  department_name?: string;
  phone?: string;
  email?: string;
  office_hours?: string;
  address?: string;
  escalation_level?: number;
  is_active: boolean;
}

export interface EligibilityRuleItem {
  id: number;
  is_eligible: boolean;
  title: string;
  description: string;
  title_en: string;
  title_hi?: string;
  title_or?: string;
  description_en: string;
  description_hi?: string;
  description_or?: string;
  reference_note?: string;
  sort_order: number;
  is_active: boolean;
}

export interface ProcessStageItem {
  step: number;
  code: string;
  title: string;
  summary: string;
}

export const publicPortalService = {
  getFaqs: async (params?: { lang?: string; category?: string; search?: string }): Promise<FAQItem[]> => {
    const res = await api.get<FAQItem[]>('/public/faqs', { params });
    return res.data;
  },
  getContacts: async (): Promise<PublicContactItem[]> => {
    const res = await api.get<PublicContactItem[]>('/public/contacts');
    return res.data;
  },
  getEligibility: async (lang = 'en'): Promise<EligibilityRuleItem[]> => {
    const res = await api.get<EligibilityRuleItem[]>('/public/eligibility', { params: { lang } });
    return res.data;
  },
  getProcessGuide: async (lang = 'en'): Promise<ProcessStageItem[]> => {
    const res = await api.get<ProcessStageItem[]>('/public/process-guide', { params: { lang } });
    return res.data;
  },

  // Admin CMS
  adminListFaqs: async (): Promise<FAQItem[]> => {
    const res = await api.get<FAQItem[]>('/admin/faqs');
    return res.data;
  },
  adminCreateFaq: async (payload: Partial<FAQItem>): Promise<FAQItem> => {
    const res = await api.post<FAQItem>('/admin/faqs', payload);
    return res.data;
  },
  adminDeleteFaq: async (id: number): Promise<void> => {
    await api.delete(`/admin/faqs/${id}`);
  },
  adminListContacts: async (): Promise<PublicContactItem[]> => {
    const res = await api.get<PublicContactItem[]>('/admin/contacts');
    return res.data;
  },
  adminCreateContact: async (payload: Partial<PublicContactItem>): Promise<PublicContactItem> => {
    const res = await api.post<PublicContactItem>('/admin/contacts', payload);
    return res.data;
  },
  adminDeleteContact: async (id: number): Promise<void> => {
    await api.delete(`/admin/contacts/${id}`);
  },
  adminListEligibility: async (): Promise<EligibilityRuleItem[]> => {
    const res = await api.get<EligibilityRuleItem[]>('/admin/eligibility');
    return res.data;
  },
  adminCreateEligibility: async (payload: Partial<EligibilityRuleItem>): Promise<EligibilityRuleItem> => {
    const res = await api.post<EligibilityRuleItem>('/admin/eligibility', payload);
    return res.data;
  },
  adminDeleteEligibility: async (id: number): Promise<void> => {
    await api.delete(`/admin/eligibility/${id}`);
  },

  // Password Recovery
  forgotPassword: async (email: string): Promise<{ message: string; email_dispatched: boolean }> => {
    const res = await api.post('/auth/forgot-password', { email });
    return res.data;
  },
  resetPassword: async (token: string, new_password: string): Promise<{ message: string }> => {
    const res = await api.post('/auth/reset-password', { token, new_password });
    return res.data;
  },
};

export default publicPortalService;
