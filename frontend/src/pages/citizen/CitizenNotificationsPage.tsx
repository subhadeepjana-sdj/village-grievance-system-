import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Check,
  CheckCheck,
  Clock,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { NotificationItem } from '../../services/adminService';
import grievanceLifecycleService from '../../services/grievanceLifecycleService';

export const CitizenNotificationsPage: React.FC = () => {
  const navigate = useNavigate();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadNotifications = async () => {
    setLoading(true);
    setError('');
    try {
      const [listData, unreadData] = await Promise.all([
        grievanceLifecycleService.getMyNotifications({ unread_only: unreadOnly }),
        grievanceLifecycleService.getMyUnreadCount(),
      ]);
      setItems(Array.isArray(listData) ? listData : []);
      setUnreadCount(unreadData?.unread_count || 0);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, [unreadOnly]);

  const handleMarkRead = async (id: string) => {
    try {
      await grievanceLifecycleService.markMyNotificationRead(id);
      await loadNotifications();
    } catch (err) {
      console.error(err);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await grievanceLifecycleService.markAllMyNotificationsRead();
      await loadNotifications();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-6">
      <div className="gis-card p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F0FE] text-[#0047BA] text-[11px] font-bold uppercase tracking-wider mb-2">
            <Bell className="w-3.5 h-3.5" /> Citizen Updates & Alerts
          </div>
          <h1 className="text-2xl font-black text-[#1A202C] tracking-tight">
            Notifications {unreadCount > 0 && <span className="text-sm font-bold text-[#0047BA]">({unreadCount} unread)</span>}
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Stay updated on complaint submissions, clarification requests, interim delay updates, resolutions, and appeal decisions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setUnreadOnly((prev) => !prev)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              unreadOnly
                ? 'bg-[#0047BA] text-white border-[#0047BA]'
                : 'bg-white text-[#1A202C] border-[#E2E8F0] hover:bg-[#F8FAFC]'
            }`}
          >
            {unreadOnly ? 'Showing Unread Only' : 'Filter: Unread Only'}
          </button>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" /> Mark All Read
            </button>
          )}

          <button
            type="button"
            onClick={loadNotifications}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-white text-xs font-bold text-[#1A202C] hover:bg-[#F8FAFC] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="gis-card p-10 text-center text-xs text-[#64748B]">
          Loading notifications...
        </div>
      ) : items.length === 0 ? (
        <div className="gis-card p-10 text-center space-y-2">
          <Bell className="w-8 h-8 text-[#94A3B8] mx-auto" />
          <h3 className="text-sm font-black text-[#1A202C]">No Notifications</h3>
          <p className="text-xs text-[#64748B]">
            {unreadOnly ? 'You have read all notifications.' : 'Updates about your grievances will appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <div
              key={n.id}
              className={`gis-card p-5 border-l-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                n.is_read ? 'border-l-slate-300 opacity-85' : 'border-l-[#0047BA]'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#E8F0FE] text-[#0047BA]">
                    {n.category.replace(/_/g, ' ')}
                  </span>
                  {n.related_complaint_number && (
                    <span className="font-mono text-[11px] font-bold text-[#475569] bg-slate-100 px-2 py-0.5 rounded">
                      {n.related_complaint_number}
                    </span>
                  )}
                  {!n.is_read && (
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      New
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-bold text-[#1A202C]">{n.title}</h3>
                <p className="text-xs text-[#475569]">{n.message}</p>
                <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                  <Clock className="w-3 h-3" />
                  <span>{new Date(n.created_at).toLocaleString()}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(n.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-xs font-bold text-[#1A202C] hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" /> Mark Read
                  </button>
                )}
                {n.action_url && (
                  <button
                    type="button"
                    onClick={() => navigate(n.action_url!)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0047BA] text-white text-xs font-bold hover:bg-[#00368C] cursor-pointer"
                  >
                    {n.action_label || 'Open'} <ExternalLink className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default CitizenNotificationsPage;
