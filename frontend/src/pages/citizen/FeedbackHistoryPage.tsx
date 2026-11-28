import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Star, CheckCircle2, AlertTriangle, MessageSquare, ExternalLink } from 'lucide-react';
import { complaintService } from '../../services/complaintService';
import grievanceLifecycleService, { GrievanceFeedbackItem } from '../../services/grievanceLifecycleService';
import { Complaint } from '../../types';

export const FeedbackHistoryPage: React.FC = () => {
  const [feedbackList, setFeedbackList] = useState<GrievanceFeedbackItem[]>([]);
  const [unratedResolved, setUnratedResolved] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const [fb, complaints] = await Promise.all([
        grievanceLifecycleService.getMyFeedbackHistory(),
        complaintService.getComplaints(),
      ]);
      setFeedbackList(fb);
      const ratedComplaintIds = new Set(fb.map((item) => item.complaint_id));
      setUnratedResolved(
        complaints.filter(
          (c) => (c.status === 'RESOLVED' || c.status === 'CLOSED') && !ratedComplaintIds.has(c.id)
        )
      );
    } catch (err) {
      console.error('Failed to load feedback history', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  return (
    <div className="space-y-6">
      <div className="gis-card p-6 sm:p-7">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F0FE] text-[#0047BA] text-[11px] font-bold uppercase tracking-wider mb-2">
          <Star className="w-3.5 h-3.5" /> Citizen Satisfaction & Feedback
        </div>
        <h1 className="text-2xl font-black text-[#1A202C] tracking-tight">Feedback History</h1>
        <p className="text-xs text-[#64748B] mt-1">
          View your submitted grievance satisfaction ratings and provide feedback for newly resolved complaints.
        </p>
      </div>

      {unratedResolved.length > 0 && (
        <div className="gis-card p-6 border-l-4 border-l-amber-500 space-y-3">
          <h2 className="text-sm font-black text-[#1A202C]">
            Resolved Grievances Awaiting Your Feedback ({unratedResolved.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {unratedResolved.map((c) => (
              <div
                key={c.id}
                className="p-4 rounded-xl border border-[#EAEEF4] bg-[#F8FAFC] flex items-center justify-between gap-3"
              >
                <div>
                  <span className="font-mono text-xs font-bold text-[#0047BA]">{c.complaint_number}</span>
                  <p className="text-xs font-bold text-[#1A202C] mt-0.5">{c.title}</p>
                  <p className="text-[11px] text-[#64748B]">{c.department_name || c.category}</p>
                </div>
                <Link
                  to={`/citizen/complaints/${c.id}?tab=feedback`}
                  className="btn-gis-primary text-xs !py-2 !px-3.5 shrink-0"
                >
                  Rate Now
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="gis-card p-10 text-center text-xs text-[#64748B]">Loading feedback history...</div>
      ) : feedbackList.length === 0 ? (
        <div className="gis-card p-10 text-center space-y-2">
          <MessageSquare className="w-8 h-8 text-[#94A3B8] mx-auto" />
          <h3 className="text-sm font-black text-[#1A202C]">No Feedback Submitted Yet</h3>
          <p className="text-xs text-[#64748B]">
            Once a complaint is marked Resolved or Closed, you can submit a 1–5 star rating inside the complaint details page.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {feedbackList.map((item) => (
            <div key={item.id} className="gis-card p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#E8F0FE] text-[#0047BA]">
                      {item.complaint_number || `#${item.complaint_id}`}
                    </span>
                    <span className="text-xs font-semibold text-[#64748B]">
                      {item.department_name || 'Department'}
                    </span>
                    {item.is_issue_resolved ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        <CheckCircle2 className="w-3 h-3" /> Issue Resolved: Yes
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                        <AlertTriangle className="w-3 h-3" /> Issue Resolved: No
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-[#1A202C]">{item.complaint_title}</h3>
                </div>

                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      className={`w-4 h-4 ${
                        star <= item.rating ? 'text-amber-400 fill-amber-400' : 'text-slate-200'
                      }`}
                    />
                  ))}
                  <span className="ml-1.5 text-xs font-black text-[#1A202C]">{item.rating}/5</span>
                </div>
              </div>

              {item.comment && <p className="text-xs text-[#475569]">{item.comment}</p>}

              {item.admin_review_note && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900">
                  <span className="font-bold">Official Follow-up Note:</span> {item.admin_review_note}
                </div>
              )}

              <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                <span>Submitted {new Date(item.created_at).toLocaleString()}</span>
                <Link
                  to={`/citizen/complaints/${item.complaint_id}`}
                  className="inline-flex items-center gap-1 font-bold text-[#0047BA] hover:underline"
                >
                  View Grievance <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default FeedbackHistoryPage;
