import React from 'react';
import { Star } from 'lucide-react';

export const ComplaintFeedbackTab = ({
  feedback,
  isResolvedOrClosed,
  isCitizen,
  rating,
  setRating,
  issueResolved,
  setIssueResolved,
  feedbackComment,
  setFeedbackComment,
  busy,
  handleSubmitFeedback,
}) => {
  return (
    <div className="gis-card p-6 space-y-4">
      <h2 className="text-sm font-black text-[#1A202C]">Grievance Satisfaction Feedback</h2>
      {feedback ? (
        <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#EAEEF4] space-y-2 text-xs">
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <Star
                key={star}
                className={`w-4 h-4 ${star <= feedback.rating ? 'text-amber-400 fill-amber-400' : 'text-slate-200'}`}
              />
            ))}
            <span className="ml-2 font-black">{feedback.rating}/5</span>
          </div>
          <p className="font-bold">
            Issue Actually Resolved: {feedback.is_issue_resolved ? 'Yes' : 'No (Flagged Negative)'}
          </p>
          {feedback.comment && <p className="text-[#475569]">{feedback.comment}</p>}
          {feedback.admin_review_note && (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-blue-900">
              <span className="font-bold">Admin Review:</span> {feedback.admin_review_note}
            </div>
          )}
        </div>
      ) : !isResolvedOrClosed ? (
        <p className="text-xs text-[#64748B]">
          Feedback and satisfaction ratings become available once the complaint is marked Resolved or Closed.
        </p>
      ) : isCitizen ? (
        <form onSubmit={handleSubmitFeedback} className="space-y-4 max-w-xl">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#1A202C] block">Rate Resolution Quality (1–5 Stars)</label>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => setRating(num)}
                  className="p-1.5 rounded-lg hover:bg-amber-50 cursor-pointer"
                  aria-label={`Rate ${num} out of 5 stars`}
                >
                  <Star
                    className={`w-6 h-6 ${num <= rating ? 'text-amber-400 fill-amber-400' : 'text-slate-300'}`}
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#1A202C] block">Was the issue actually resolved on the ground?</label>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setIssueResolved(true)}
                className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                  issueResolved ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white border-[#E2E8F0]'
                }`}
              >
                Yes, Issue Resolved
              </button>
              <button
                type="button"
                onClick={() => setIssueResolved(false)}
                className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                  !issueResolved ? 'bg-red-600 text-white border-red-600' : 'bg-white border-[#E2E8F0]'
                }`}
              >
                No, Issue Persists
              </button>
            </div>
          </div>

          <textarea
            rows={3}
            value={feedbackComment}
            onChange={(e) => setFeedbackComment(e.target.value)}
            placeholder="Share your feedback about responsiveness and resolution quality..."
            className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs"
          />

          <button type="submit" disabled={busy} className="btn-gis-primary text-xs !py-2.5 !px-5">
            Submit Grievance Feedback
          </button>
        </form>
      ) : (
        <p className="text-xs text-[#64748B]">Citizen has not submitted satisfaction feedback yet.</p>
      )}
    </div>
  );
};

export default ComplaintFeedbackTab;
