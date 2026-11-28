export type ComplaintStatus = 
  | 'SUBMITTED' 
  | 'ACKNOWLEDGED' 
  | 'ASSIGNED' 
  | 'UNDER_REVIEW' 
  | 'IN_PROGRESS' 
  | 'AWAITING_CITIZEN_RESPONSE'
  | 'RESOLVED' 
  | 'REJECTED' 
  | 'CLOSED';

export type ComplaintPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface ComplaintStatusHistoryItem {
  id: number;
  old_status?: string;
  new_status: string;
  changed_by: string;
  remarks?: string;
  timestamp: string;
}

export interface Complaint {
  id: number;
  complaint_number: string;
  user_id: number;
  village_id?: number;
  department_id?: number;
  assigned_officer_id?: number;
  category: string;
  title: string;
  description: string;
  location?: string;
  status: ComplaintStatus;
  priority: ComplaintPriority;
  file_path?: string;
  expected_resolution_date?: string;
  created_at: string;
  updated_at: string;
  citizen_name?: string;
  department_name?: string;
  assigned_officer_name?: string;
  assigned_officer_designation?: string;
  village_name?: string;
  history?: ComplaintStatusHistoryItem[];
}
