import React, { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api from "../api/client";
import GeoCivicLogo from "./GeoCivicLogo";

// ─── Crisp SVG Icons ──────────────────────────────────────────

const DashboardIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);

const LiveMonitorIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="3" width="20" height="14" rx="2.5" />
    <path d="M8 21h8M12 17v4" />
    <path d="M6 10l3 3 3-4 3 3 3-3" strokeWidth="1.6" />
  </svg>
);

const AlertsIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    <circle cx="18" cy="4" r="3" fill="#06B6D4" stroke="#0B132B" strokeWidth="1.5" />
  </svg>
);

const ComplaintsIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="9" y1="13" x2="15" y2="13" />
    <line x1="9" y1="17" x2="13" y2="17" />
  </svg>
);

const TrackIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
    <circle cx="11" cy="11" r="3" strokeWidth="1.2" />
  </svg>
);

const DepartmentsIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="17" rx="2" />
    <line x1="9" y1="4" x2="9" y2="21" />
    <line x1="15" y1="4" x2="15" y2="21" />
    <line x1="3" y1="9" x2="21" y2="9" />
    <line x1="3" y1="15" x2="21" y2="15" />
  </svg>
);

const AnalyticsIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" />
    <line x1="6" y1="20" x2="6" y2="14" /><line x1="3" y1="20" x2="21" y2="20" />
    <polyline points="3 10 9 5 14 9 21 2" strokeWidth="1.8" />
  </svg>
);

const AIVerifyIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <path d="M9 12l2 2 4-4" strokeWidth="2" />
  </svg>
);

const RagIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="4" y="4" width="16" height="16" rx="2" />
    <rect x="9" y="9" width="6" height="6" />
    <line x1="9" y1="1" x2="9" y2="4" /><line x1="15" y1="1" x2="15" y2="4" />
    <line x1="9" y1="20" x2="9" y2="23" /><line x1="15" y1="20" x2="15" y2="23" />
    <line x1="20" y1="9" x2="23" y2="9" /><line x1="20" y1="14" x2="23" y2="14" />
    <line x1="1" y1="9" x2="4" y2="9" /><line x1="1" y1="14" x2="4" y2="14" />
  </svg>
);

const KnowledgeBaseIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="12" cy="5" rx="9" ry="3" />
    <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
    <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
  </svg>
);

const FeedbackIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    <line x1="12" y1="8" x2="12" y2="12" />
    <line x1="12" y1="15" x2="12.01" y2="15" strokeWidth="2.5" />
  </svg>
);

const EvalReportsIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <circle cx="12" cy="14" r="3" />
    <path d="M10 16.5l-1 3.5 3-1.5 3 1.5-1-3.5" />
  </svg>
);

const UsersIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

const SecurityIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

const SettingsIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

const LogoutIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" />
  </svg>
);

const NAVIGATION_SECTIONS = [
  {
    category: "OVERVIEW",
    items: [
      { name: "Dashboard", label: "Dashboard", to: "/admin/dashboard", Icon: DashboardIcon },
      { name: "Live Monitoring", label: "Live Monitoring", to: "/admin/live-monitoring", Icon: LiveMonitorIcon },
    ]
  },
  {
    category: "GRIEVANCE OPERATIONS",
    items: [
      { name: "Complaints", label: "Complaints", to: "/admin/complaints", Icon: ComplaintsIcon },
      { name: "Track Grievance", label: "Track Grievance", to: "/track", Icon: TrackIcon },
      { name: "Departments & Escalations", label: "Departments & Escalations", to: "/department/dashboard", Icon: DepartmentsIcon },
      { name: "Reports & Analytics", label: "Reports & Analytics", to: "/admin/reports", Icon: AnalyticsIcon },
    ]
  },
  {
    category: "AI INTELLIGENCE",
    items: [
      { name: "AI Verification Center", label: "AI Verification Center", to: "/admin/ai-monitoring?tab=verification", Icon: AIVerifyIcon },
      { name: "Model & RAG Management", label: "Model & RAG Management", to: "/admin/ai-monitoring?tab=models", Icon: RagIcon },
      { name: "Knowledge Base", label: "Knowledge Base", to: "/knowledge-base", Icon: KnowledgeBaseIcon },
      { name: "AI Feedback & Error Review", label: "AI Feedback & Error Review", to: "/admin/ai-monitoring?tab=feedback", Icon: FeedbackIcon },
    ]
  },
  {
    category: "RESEARCH & EVALUATION",
    items: [
      { name: "Research Dashboard", label: "Research Dashboard", to: "/research", Icon: AnalyticsIcon },
      { name: "Experiments & Model Comparison", label: "Experiments & Model Comparison", to: "/research?tab=experiments", Icon: RagIcon },
      { name: "Evaluation Dataset", label: "Evaluation Dataset", to: "/research?tab=dataset", Icon: KnowledgeBaseIcon },
      { name: "Evaluation Reports", label: "Evaluation Reports", to: "/research?tab=reports", Icon: EvalReportsIcon },
    ]
  },
  {
    category: "ADMINISTRATION",
    items: [
      { name: "Users & Roles", label: "Users & Roles", to: "/admin/officers", Icon: UsersIcon },
      { name: "Audit Logs & Security", label: "Audit Logs & Security", to: "/admin/ai-monitoring?tab=audit", Icon: SecurityIcon },
      { name: "Platform Settings", label: "Platform Settings", to: "/admin/settings", Icon: SettingsIcon },
    ]
  }
];

const CITIZEN_NAVIGATION_SECTIONS = [
  {
    category: "CITIZEN PORTAL",
    items: [
      { name: "Citizen Dashboard", label: "My Complaints", to: "/citizen/dashboard", Icon: DashboardIcon },
      { name: "File Grievance", label: "File Grievance", to: "/submit", Icon: ComplaintsIcon },
      { name: "Track Grievance", label: "Track Grievance", to: "/track", Icon: TrackIcon },
      { name: "My Appeals", label: "My Appeals", to: "/citizen/appeals", Icon: EvalReportsIcon },
      { name: "Notifications", label: "Notifications", to: "/citizen/notifications", Icon: AlertsIcon },
      { name: "Feedback History", label: "Feedback History", to: "/citizen/feedback", Icon: FeedbackIcon },
      { name: "Profile & Settings", label: "Profile & Settings", to: "/citizen/profile", Icon: SettingsIcon },
    ]
  },
  {
    category: "SERVICES & AI HELP",
    items: [
      { name: "AI Assistant", label: "AI Assistant", to: "/ai-assistant", Icon: AIVerifyIcon },
      { name: "Knowledge Base", label: "Knowledge Base", to: "/knowledge-base", Icon: KnowledgeBaseIcon },
      { name: "Village Services", label: "Village Services", to: "/citizen/services", Icon: DepartmentsIcon },
    ]
  }
];

const Sidebar = ({ collapsed = false, onToggleCollapse, mobileOpen = false, onCloseMobile }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isCitizen = user?.role === "CITIZEN";
  const sections = isCitizen ? CITIZEN_NAVIGATION_SECTIONS : NAVIGATION_SECTIONS;

  const resolveActiveTab = (path, search, citizenMode) => {
    if (citizenMode) {
      if (path.includes("/submit") || path.includes("/complaints/new")) return "File Grievance";
      if (path.includes("/citizen/appeals")) return "My Appeals";
      if (path.includes("/citizen/notifications")) return "Notifications";
      if (path.includes("/citizen/feedback")) return "Feedback History";
      if (path.includes("/citizen/profile")) return "Profile & Settings";
      if (path.includes("/track")) return "Track Grievance";
      if (path.includes("/ai-assistant")) return "AI Assistant";
      if (path.includes("/knowledge-base")) return "Knowledge Base";
      if (path.includes("/citizen/services")) return "Village Services";
      return "Citizen Dashboard";
    }
    if (path === "/admin/live-monitoring") return "Live Monitoring";
    if (path === "/admin/reports") return "Reports & Analytics";
    if (path === "/admin/settings") return "Platform Settings";
    if (path === "/admin/officers") return "Users & Roles";
    if (path === "/admin/ai-monitoring") {
      const tab = new URLSearchParams(search).get("tab");
      if (tab === "verification") return "AI Verification Center";
      if (tab === "models") return "Model & RAG Management";
      if (tab === "feedback") return "AI Feedback & Error Review";
      if (tab === "audit") return "Audit Logs & Security";
      return "AI Verification Center";
    }
    if (path === "/panchayat/dashboard" || path === "/admin/complaints") return "Complaints";
    if (path === "/track") return "Track Grievance";
    if (path === "/department/dashboard" || path === "/admin/appeals") return "Departments & Escalations";
    if (path === "/research" || path === "/research/dashboard") {
      const tab = new URLSearchParams(search).get("tab");
      if (tab === "experiments") return "Experiments & Model Comparison";
      if (tab === "dataset") return "Evaluation Dataset";
      if (tab === "reports") return "Evaluation Reports";
      return "Research Dashboard";
    }
    if (path === "/knowledge-base" || path === "/admin/knowledge-base") return "Knowledge Base";
    if (path === "/ai-assistant") return "AI Feedback & Error Review";
    return "Dashboard";
  };

  const [activeTab, setActiveTab] = useState(() =>
    resolveActiveTab(window.location.pathname, window.location.search, user?.role === "CITIZEN")
  );
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  useEffect(() => {
    setActiveTab(resolveActiveTab(location.pathname, location.search, isCitizen));
  }, [location.pathname, location.search, isCitizen]);

  useEffect(() => {
    if (!user) {
      setUnreadNotifications(0);
      return;
    }
    let mounted = true;
    const endpoint = isCitizen ? "/notifications/unread-count" : "/admin/notifications/unread-count";
    const loadUnread = () => {
      api.get(endpoint)
        .then((res) => {
          if (mounted && typeof res.data?.unread_count === "number") {
            setUnreadNotifications(res.data.unread_count);
          }
        })
        .catch(() => { });
    };
    loadUnread();
    const timer = setInterval(loadUnread, 20000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [user, isCitizen, location.pathname]);

  const renderSidebarBody = (isMobileDrawer = false) => {
    const isMini = collapsed && !isMobileDrawer;

    return (
      <div
        className="flex flex-col h-full w-full text-white select-none"
        style={{
          background: isCitizen
            ? "linear-gradient(180deg, #09152E 0%, #0D2042 60%, #0F2D54 100%)"
            : "linear-gradient(180deg, #171B3A 0%, #141836 55%, #1E244D 100%)",
        }}
      >
        {/* Top Brand + Collapse Control */}
        <div className={`border-b border-white/10 ${isMini ? "px-3 py-4" : "px-4 pt-5 pb-4"}`}>
          <div className="flex items-center justify-between gap-2">
            <Link
              to={isCitizen ? "/citizen/dashboard" : "/admin/dashboard"}
              onClick={() => isMobileDrawer && onCloseMobile?.()}
              className="flex items-center gap-3 min-w-0"
            >
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/20 to-violet-500/25 border border-cyan-400/25 flex items-center justify-center shrink-0">
                <GeoCivicLogo className="w-8 h-8" />
              </div>
              {!isMini && (
                <div className="min-w-0">
                  <div className="text-base font-black tracking-tight text-white font-heading leading-none">
                    GEO CIVIC
                  </div>
                  <div className="text-[10.5px] font-semibold text-cyan-300/85 mt-1 truncate">
                    {isCitizen ? "Citizen Portal" : "Civic Governance SaaS"}
                  </div>
                </div>
              )}
            </Link>

            {isMobileDrawer ? (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              onToggleCollapse && (
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  aria-label={isMini ? "Expand sidebar" : "Collapse sidebar"}
                  title={isMini ? "Expand sidebar" : "Collapse sidebar"}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
                >
                  {isMini ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                </button>
              )
            )}
          </div>

          {!isMini && (
            <div className="mt-3 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-cyan-500/15 via-indigo-500/15 to-violet-500/15 border border-cyan-400/20 text-[9.5px] font-extrabold text-cyan-200 tracking-widest uppercase text-center">
              {isCitizen ? "Evidence-Grounded Citizen Desk" : "Admin & AI Command Suite"}
            </div>
          )}
        </div>

        {/* Scrollable Navigation Links */}
        <nav className="flex-1 overflow-y-auto gis-sidebar-scroll py-3 px-2.5 space-y-4">
          {sections.map((section) => (
            <div key={section.category}>
              {!isMini && (
                <div className="px-3 mb-1.5 text-[10px] font-extrabold text-slate-400/80 tracking-widest uppercase">
                  {section.category}
                </div>
              )}

              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const isMatch = activeTab === item.name;
                  const showBadge =
                    (item.name === "Notifications & Alerts" || item.name === "Notifications") &&
                    unreadNotifications > 0;

                  return (
                    <Link
                      key={item.name}
                      to={item.to}
                      title={isMini ? item.label : undefined}
                      onClick={() => {
                        setActiveTab(item.name);
                        if (isMobileDrawer) onCloseMobile?.();
                      }}
                      className={`group relative flex items-center gap-3 rounded-xl transition-all duration-150 ${isMini ? "justify-center px-2 py-2.5" : "px-3 py-2.5"
                        } ${isMatch
                          ? "bg-gradient-to-r from-cyan-500/20 via-indigo-500/25 to-violet-500/20 text-white border border-cyan-400/30 shadow-sm shadow-cyan-500/10"
                          : "text-slate-300/90 hover:text-white hover:bg-white/8 border border-transparent"
                        }`}
                    >
                      {isMatch && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-gradient-to-b from-cyan-400 to-violet-400"
                        />
                      )}

                      <span
                        className={`flex items-center justify-center shrink-0 transition-colors ${isMatch ? "text-cyan-300" : "text-slate-400 group-hover:text-cyan-200"
                          }`}
                      >
                        <item.Icon />
                      </span>

                      {!isMini && (
                        <span className={`flex-1 text-[12.5px] truncate ${isMatch ? "font-bold" : "font-medium"}`}>
                          {item.label}
                        </span>
                      )}

                      {showBadge && (
                        <span
                          className={`${isMini
                            ? "absolute top-1 right-1 min-w-[16px] h-4 px-1"
                            : "px-1.5 py-0.5"
                            } rounded-full text-[10px] font-extrabold bg-gradient-to-r from-cyan-400 to-teal-400 text-slate-950 flex items-center justify-center`}
                        >
                          {unreadNotifications}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Actions */}
        <div className="p-3 border-t border-white/10">
          <button
            type="button"
            onClick={() => {
              logout();
              if (isMobileDrawer) onCloseMobile?.();
              navigate("/login");
            }}
            aria-label="Sign out of portal"
            title={isMini ? "Sign Out" : undefined}
            className={`w-full flex items-center gap-2.5 rounded-xl bg-white/8 hover:bg-rose-500/20 border border-white/10 hover:border-rose-400/40 text-slate-200 hover:text-rose-200 transition cursor-pointer ${isMini ? "justify-center p-2.5" : "px-3.5 py-2.5"
              }`}
          >
            <LogoutIcon />
            {!isMini && <span className="text-xs font-semibold">Sign Out</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sticky Collapsible Sidebar */}
      <aside
        className={`hidden lg:block sticky top-0 h-screen shrink-0 z-30 border-r border-cyan-500/15 shadow-2xl transition-all duration-200 ${collapsed ? "w-[78px]" : "w-[258px]"
          }`}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile & Tablet Slide-Over Sidebar */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            />
            <motion.aside
              initial={{ x: -270 }}
              animate={{ x: 0 }}
              exit={{ x: -270 }}
              transition={{ type: "spring", damping: 28, stiffness: 280 }}
              className="relative w-[268px] max-w-[85vw] h-full z-10 shadow-2xl border-r border-cyan-500/20"
            >
              {renderSidebarBody(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};

export default Sidebar;
