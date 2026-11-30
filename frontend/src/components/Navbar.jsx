import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import api from '../api/client';
import GeoCivicLogo from './GeoCivicLogo';
import { useTranslation } from 'react-i18next';
import { setPortalLanguage } from '../i18n';
import {
  Menu,
  X,
  Search,
  Bell,
  Settings,
  LogIn,
  Sparkles,
  ShieldCheck,
  User as UserIcon,
  ChevronDown,
  Check,
  HelpCircle,
  Globe,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

/** @param {{ sidebarCollapsed?: boolean; onToggleSidebar?: () => void; onOpenMobileSidebar?: () => void }} props */
const Navbar = ({ sidebarCollapsed = false, onToggleSidebar, onOpenMobileSidebar }) => {
  const { user, switchRole } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { i18n } = useTranslation();
  const activeLang = (i18n.language || 'en').slice(0, 2);
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [alertCount, setAlertCount] = useState(0);
  const profileMenuRef = useRef(null);

  useEffect(() => {
    let active = true;
    if (!user) {
      setAlertCount(0);
      return;
    }
    const fetchCount = () => {
      const endpoint = user.role === 'CITIZEN' ? '/notifications/unread-count' : '/admin/notifications/unread-count';
      api.get(endpoint)
        .then((res) => {
          if (active && typeof res.data?.unread_count === 'number') {
            setAlertCount(res.data.unread_count);
          }
        })
        .catch(() => {});
    };
    fetchCount();
    const timer = setInterval(fetchCount, 20000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [user, location.pathname]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) {
        setProfileMenuOpen(false);
      }
    };
    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setProfileMenuOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleRoleSelect = async (targetRole) => {
    setSwitchingRole(targetRole);
    try {
      await switchRole(targetRole);
      setProfileMenuOpen(false);
      navigate(targetRole === 'ADMIN' ? '/admin/dashboard' : '/citizen/dashboard');
    } finally {
      setSwitchingRole(null);
    }
  };

  const getPageMeta = () => {
    const path = location.pathname;
    const tab = new URLSearchParams(location.search).get('tab');
    if (path === '/' || path === '/dashboard' || path === '/admin/dashboard') {
      return { group: 'Overview', title: 'Command Dashboard' };
    }
    if (path.includes('/admin/live-monitoring')) {
      return { group: 'Overview', title: 'Live Monitoring' };
    }
    if (path.includes('/admin/reports')) {
      return { group: 'Grievance Operations', title: 'Reports & Analytics' };
    }
    if (path.includes('/admin/settings')) {
      return { group: 'Administration', title: 'Platform Settings' };
    }
    if (path.includes('/admin/appeals')) return { group: 'Grievance Operations', title: 'Appeals Management' };
    if (path.includes('/admin/officers')) return { group: 'Administration', title: 'Users & Roles' };
    if (path.includes('/citizen/appeals')) return { group: 'Citizen Portal', title: 'My Appeals' };
    if (path.includes('/citizen/feedback')) return { group: 'Citizen Portal', title: 'Feedback History' };
    if (path.includes('/citizen/profile')) return { group: 'Citizen Portal', title: 'Profile & Settings' };
    if (path.includes('/complaints/')) return { group: 'Grievance Operations', title: 'Grievance Workspace' };
    if (path.includes('/notifications')) return { group: 'Alerts', title: 'Notifications & Alerts' };
    if (path.includes('/ai-monitoring')) {
      if (tab === 'verification') return { group: 'AI Intelligence', title: 'AI Verification Center' };
      if (tab === 'models') return { group: 'AI Intelligence', title: 'Model & RAG Management' };
      if (tab === 'feedback') return { group: 'AI Intelligence', title: 'AI Feedback & Error Review' };
      if (tab === 'audit') return { group: 'Administration', title: 'Audit Logs & Security' };
      return { group: 'AI Intelligence', title: 'AI Verification & Telemetry' };
    }
    if (path.includes('/citizen/dashboard')) return { group: 'Citizen Portal', title: 'Citizen Portal' };
    if (path.includes('/panchayat') || path.includes('/admin/complaints')) {
      return { group: 'Grievance Operations', title: 'Complaint Management' };
    }
    if (path.includes('/department')) return { group: 'Grievance Operations', title: 'Departments & Escalations' };
    if (path.includes('/submit')) return { group: 'Citizen Portal', title: 'File Grievance' };
    if (path.includes('/track')) return { group: 'Grievance Operations', title: 'Track Grievance' };
    if (path.includes('/ai-assistant')) return { group: 'AI Intelligence', title: 'AI Assistant & Evidence' };
    if (path.includes('/research')) {
      if (tab === 'experiments') return { group: 'Research & Evaluation', title: 'Experiments & Model Comparison' };
      if (tab === 'dataset') return { group: 'Research & Evaluation', title: 'Evaluation Dataset' };
      if (tab === 'reports') return { group: 'Research & Evaluation', title: 'Evaluation Reports' };
      return { group: 'Research & Evaluation', title: 'Research Dashboard' };
    }
    if (path.includes('/knowledge-base')) return { group: 'AI Intelligence', title: 'Knowledge Base' };
    if (path.includes('/login')) return { group: 'Auth', title: 'System Login' };
    if (path.includes('/register')) return { group: 'Auth', title: 'Citizen Registration' };
    return { group: 'Overview', title: 'Dashboard' };
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    navigate(`/track?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  // Authenticated executive / citizen shell topbar
  if (user) {
    const isCitizen = user.role === 'CITIZEN';
    const pageMeta = getPageMeta();
    return (
      <header className="sticky top-0 z-30 w-full min-h-[4rem] bg-white/85 dark:bg-[#0F132C]/90 backdrop-blur-xl px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 gap-4 transition-colors">
        {/* Left: Sidebar toggles + Breadcrumb + Page Title + Search Input */}
        <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="lg:hidden p-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0"
            aria-label="Open navigation drawer"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Desktop Collapse Trigger */}
          {onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              className="hidden lg:inline-flex p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-cyan-600 dark:hover:text-cyan-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition cursor-pointer shrink-0"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-5 h-5" /> : <PanelLeftClose className="w-5 h-5" />}
            </button>
          )}

          <div className="min-w-0">
            <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
              <Link to={isCitizen ? '/citizen/dashboard' : '/admin/dashboard'} className="hover:text-cyan-600 dark:hover:text-cyan-300 transition">
                Portal
              </Link>
              <span>/</span>
              <span>{pageMeta.group}</span>
              <span>/</span>
              <span className="text-indigo-700 dark:text-cyan-300 font-bold truncate">{pageMeta.title}</span>
            </nav>
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
                {pageMeta.title}
              </h1>
              <span
                className={`hidden md:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                  isCitizen
                    ? 'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30'
                    : 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30'
                }`}
              >
                {isCitizen ? 'Citizen Space' : 'Admin SaaS'}
              </span>
            </div>
          </div>

          {/* Search Pill Input */}
          <form onSubmit={handleSearchSubmit} className="hidden xl:block flex-1 max-w-xs ml-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search complaints, ward, or ID..."
                className="w-full pl-9 pr-4 py-1.5 text-xs bg-slate-100 dark:bg-[#111C3D] border border-transparent focus:border-cyan-500 rounded-full text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:bg-white dark:focus:bg-[#0B132B] transition"
              />
            </div>
          </form>
        </div>

        {/* Right: Theme toggle, Notifications, Language, Help, Settings, Profile */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Light / Dark Mode Switch */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to Light Mode' : 'Switch to Deep Navy Dark Mode'}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C3D] text-slate-700 dark:text-cyan-300 hover:border-cyan-500/60 transition cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-700" />}
          </button>

          {/* Notification Bell */}
          <Link
            to={isCitizen ? '/citizen/notifications' : '/admin/notifications'}
            className="relative p-2 rounded-xl text-slate-700 dark:text-slate-200 hover:text-cyan-600 dark:hover:text-cyan-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition"
            title={`${alertCount} Unread Notifications`}
            aria-label={`${alertCount} unread notifications`}
          >
            <Bell className="w-5 h-5" />
            {alertCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[1.15rem] h-[1.15rem] px-1 bg-gradient-to-r from-cyan-500 to-teal-500 text-slate-950 font-black text-[10px] rounded-full flex items-center justify-center shadow-xs">
                {alertCount}
              </span>
            )}
          </Link>

          {/* Language Selector */}
          <div className="hidden md:flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C3D] px-1.5 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300">
            <Globe className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 mr-0.5" />
            {['en', 'hi', 'or'].map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setPortalLanguage(code)}
                aria-label={`Switch portal language to ${code.toUpperCase()}`}
                className={`px-1.5 py-0.5 rounded-lg cursor-pointer uppercase transition ${
                  activeLang === code
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white'
                    : 'hover:text-cyan-600 dark:hover:text-cyan-300'
                }`}
              >
                {code}
              </button>
            ))}
          </div>

          <Link
            to="/help"
            className="hidden sm:inline-flex p-2 rounded-xl text-slate-700 dark:text-slate-200 hover:text-cyan-600 dark:hover:text-cyan-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition"
            title="Help, FAQs & Contacts"
            aria-label="Help Center, FAQs, and Contacts"
          >
            <HelpCircle className="w-5 h-5" />
          </Link>

          <Link
            to={isCitizen ? '/citizen/profile' : '/admin/settings'}
            className="hidden sm:inline-flex p-2 rounded-xl text-slate-700 dark:text-slate-200 hover:text-cyan-600 dark:hover:text-cyan-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition"
            title="Platform Settings"
            aria-label="Platform Settings"
          >
            <Settings className="w-5 h-5" />
          </Link>

          {/* User Profile Switcher */}
          <div className="relative pl-1" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => setProfileMenuOpen((prev) => !prev)}
              aria-expanded={profileMenuOpen}
              aria-haspopup="menu"
              aria-label="User profile and role menu"
              className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/80 focus:outline-none focus:ring-2 focus:ring-cyan-500/30 transition cursor-pointer"
            >
              <div className="w-8 h-8 rounded-full ring-2 ring-cyan-500/30 bg-gradient-to-br from-[#1E3A8A] via-indigo-600 to-violet-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                {(user.name || 'US').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
              </div>
              <div className="hidden sm:block leading-tight text-left">
                <span className="font-bold text-xs text-slate-900 dark:text-white block">
                  {user.name || 'System Administrator'}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block capitalize">
                  {user.role === 'ADMIN' ? 'Admin' : isCitizen ? 'Citizen' : (user.role || 'Admin').toLowerCase().replace('_', ' ')}
                </span>
              </div>
              <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform duration-150 ${profileMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {profileMenuOpen && (
              <div
                role="menu"
                aria-label="Switch portal role"
                className="absolute right-0 mt-2 w-64 bg-white dark:bg-[#0B132B] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700/80 py-2 z-50"
              >
                <div className="px-3.5 py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Select Portal Mode
                  </p>
                </div>

                <div className="p-1.5 space-y-1">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={switchingRole !== null}
                    onClick={() => handleRoleSelect('ADMIN')}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition cursor-pointer ${
                      user.role === 'ADMIN'
                        ? 'bg-indigo-50 text-indigo-900 dark:bg-violet-500/20 dark:text-white'
                        : 'text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                        user.role === 'ADMIN'
                          ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}>
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-xs font-bold block">Administrator</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Admin & AI Monitoring</span>
                      </div>
                    </div>
                    {user.role === 'ADMIN' && <Check className="w-4 h-4 text-cyan-500 shrink-0" />}
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={switchingRole !== null}
                    onClick={() => handleRoleSelect('CITIZEN')}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition cursor-pointer ${
                      isCitizen
                        ? 'bg-teal-50 text-teal-900 dark:bg-teal-500/20 dark:text-white'
                        : 'text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                        isCitizen
                          ? 'bg-gradient-to-br from-cyan-500 to-teal-500 text-slate-950'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}>
                        <UserIcon className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-xs font-bold block">Citizen User</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Citizen Grievance Portal</span>
                      </div>
                    </div>
                    {isCitizen && <Check className="w-4 h-4 text-teal-500 shrink-0" />}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>
    );
  }

  // Public visitor header
  return (
    <header className="sticky top-0 z-40 w-full bg-white/90 dark:bg-[#080F24]/90 backdrop-blur-xl border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 shadow-2xs transition-colors">
      <div className="w-full max-w-7xl mx-auto h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 sm:gap-5 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-cyan-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition lg:hidden cursor-pointer"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0B132B] via-indigo-700 to-cyan-600 p-1 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <GeoCivicLogo className="w-7 h-7" />
            </div>
            <div className="leading-tight">
              <span className="font-heading font-black text-lg text-[#0B132B] dark:text-white tracking-tight block">
                GEO CIVIC
              </span>
              <span className="text-[10px] font-semibold text-cyan-700 dark:text-cyan-400 tracking-wider uppercase block">
                Civic Intelligence
              </span>
            </div>
          </Link>

          <nav className="hidden lg:flex items-center gap-1 ml-2">
            <Link
              to="/admin/dashboard"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg text-indigo-700 dark:text-cyan-300 bg-indigo-50 dark:bg-cyan-500/15 hover:bg-indigo-100 transition"
            >
              Dashboard
            </Link>
            <Link
              to="/knowledge-base"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg text-slate-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-cyan-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              Knowledge Base
            </Link>
            <Link
              to="/research"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg text-slate-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-cyan-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              Research
            </Link>
            <Link
              to="/ai-assistant"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg text-slate-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-cyan-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition flex items-center gap-1"
            >
              <Sparkles className="w-3.5 h-3.5 text-cyan-500" /> AI Assistant
            </Link>
          </nav>
        </div>

        {/* Center Search */}
        <form onSubmit={handleSearchSubmit} className="hidden md:block flex-1 max-w-sm mx-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search complaints, ward, or ID..."
              className="w-full pl-9 pr-4 py-1.5 text-xs sm:text-sm bg-slate-100 dark:bg-[#111C3D] border border-transparent rounded-full text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-cyan-500 focus:bg-white dark:focus:bg-[#0B132B] transition"
            />
          </div>
        </form>

        {/* Right Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111C3D] text-slate-700 dark:text-cyan-300 cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-700" />}
          </button>

          <div className="hidden sm:flex items-center gap-0.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111C3D] px-2 py-1 text-[10px] font-bold">
            {['en', 'hi', 'or'].map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setPortalLanguage(code)}
                className={`px-1.5 py-0.5 rounded-full uppercase cursor-pointer ${
                  activeLang === code
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white'
                    : 'text-slate-500 dark:text-slate-300 hover:text-cyan-600'
                }`}
              >
                {code}
              </button>
            ))}
          </div>

          <Link
            to="/public-stats"
            className="hidden md:inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-cyan-600 rounded-full transition"
          >
            Public Stats
          </Link>
          <Link
            to="/help"
            className="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-cyan-600 rounded-full transition"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Help</span>
          </Link>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-[#1E3A8A] via-indigo-600 to-violet-600 rounded-full transition shadow-xs hover:brightness-110"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Login</span>
          </Link>
        </div>
      </div>

      {/* Mobile Dropdown Navigation */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-slate-200 dark:border-slate-800 py-3 space-y-1.5">
          {[
            { to: '/admin/dashboard', label: 'Dashboard' },
            { to: '/knowledge-base', label: 'Knowledge Base' },
            { to: '/research', label: 'Research Lab' },
            { to: '/ai-assistant', label: 'AI Assistant' },
            { to: '/public-stats', label: 'Public Stats' },
            { to: '/help', label: 'Help & Contacts' },
          ].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </header>
  );
};

export default Navbar;
