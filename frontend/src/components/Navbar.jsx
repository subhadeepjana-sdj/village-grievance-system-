import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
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
  LogOut, 
  LogIn, 
  PlusCircle, 
  Sparkles, 
  FileText,
  ShieldCheck,
  User as UserIcon,
  ChevronDown,
  Check,
  HelpCircle,
  Globe
} from 'lucide-react';

const Navbar = () => {
  const { user, logout, switchRole } = useAuth();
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

  const handleLogout = () => {
    logout();
    setMobileMenuOpen(false);
    navigate('/login');
  };

  const getPageTitle = () => {
    const path = location.pathname;
    if (path === '/' || path === '/dashboard' || path === '/admin/dashboard') return 'Overview';
    if (path.includes('/admin/appeals')) return 'Appeals Management';
    if (path.includes('/admin/officers')) return 'Officers & Authorities';
    if (path.includes('/citizen/appeals')) return 'My Appeals';
    if (path.includes('/citizen/feedback')) return 'Feedback History';
    if (path.includes('/citizen/profile')) return 'Profile & Settings';
    if (path.includes('/complaints/')) return 'Grievance Workspace';
    if (path.includes('/notifications')) return 'Notifications & Alerts';
    if (path.includes('/ai-monitoring')) return 'Live Monitoring';
    if (path.includes('/citizen/dashboard')) return 'Citizen Portal';
    if (path.includes('/panchayat')) return 'Panchayat Operations';
    if (path.includes('/department')) return 'Department Queue';
    if (path.includes('/submit')) return 'File Grievance';
    if (path.includes('/track')) return 'Track Complaints';
    if (path.includes('/ai-assistant')) return 'AI Assistant & Evidence';
    if (path.includes('/research')) return 'Research Telemetry';
    if (path.includes('/knowledge-base')) return 'Knowledge Base';
    if (path.includes('/login')) return 'System Login';
    if (path.includes('/register')) return 'Citizen Registration';
    return 'Overview';
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    navigate(`/track?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  // If user is authenticated (e.g. Divya Prasad / Admin), show executive dashboard top bar
  if (user) {
    return (
      <header className="sticky top-0 z-40 w-full min-h-[4rem] bg-[#F0F4F9] px-8 py-4 flex items-center justify-between border-b border-slate-200/70 gap-6">
        
        {/* Left: Hamburger + Page Title ("Panchayat Operations") + Search Input */}
        <div className="flex items-center gap-5 min-w-0 flex-1">
          <button 
            className="p-1.5 text-[#1A202C] hover:text-[#0047BA] transition shrink-0"
            aria-label="Toggle navigation"
          >
            <Menu className="w-5 h-5 stroke-[2.2]" />
          </button>

          <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight shrink-0 whitespace-nowrap">
            {getPageTitle()}
          </h1>

          {/* Search Pill Input with responsive spacing */}
          <form onSubmit={handleSearchSubmit} className="hidden lg:block flex-1 max-w-xs">
            <div className="relative">
              <Search className="w-4 h-4 text-[#8291A5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search complaints, ward, or citizen..."
                className="w-full pl-9 pr-4 py-2 text-xs bg-[#E5ECF6] border border-transparent rounded-full text-[#1A202C] placeholder-[#8291A5] focus:outline-none focus:border-[#0047BA] focus:bg-white transition"
              />
            </div>
          </form>
        </div>

        {/* Right: Notifications, Settings, Profile */}
        <div className="flex items-center gap-4 shrink-0">
          
          {/* Notification Bell showing live unread / active count */}
          <Link 
            to={user.role === 'CITIZEN' ? '/citizen/notifications' : '/admin/notifications'} 
            className="relative p-2 rounded-full text-[#1A202C] hover:text-[#0047BA] hover:bg-white/80 transition"
            title={`${alertCount} Unread Notifications`}
            aria-label={`${alertCount} unread notifications`}
          >
            <Bell className="w-5 h-5" />
            {alertCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[1.2rem] h-[1.2rem] px-1 bg-[#F59E0B] text-[#1A202C] font-black text-[10px] rounded-full flex items-center justify-center shadow-xs">
                {alertCount}
              </span>
            )}
          </Link>

          {/* Language Selector (EN / HI / OR) & Help */}
          <div className="hidden md:flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-1.5 py-1 text-[11px] font-bold text-[#475569]">
            <Globe className="w-3.5 h-3.5 text-[#0047BA] mr-0.5" />
            {['en', 'hi', 'or'].map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setPortalLanguage(code)}
                aria-label={`Switch portal language to ${code.toUpperCase()}`}
                className={`px-1.5 py-0.5 rounded cursor-pointer uppercase ${
                  activeLang === code ? 'bg-[#0047BA] text-white' : 'hover:text-[#0047BA]'
                }`}
              >
                {code}
              </button>
            ))}
          </div>

          <Link
            to="/help"
            className="p-2 rounded-full text-[#1A202C] hover:text-[#0047BA] hover:bg-white/80 transition"
            title="Help, FAQs & Contacts"
            aria-label="Help Center, FAQs, and Contacts"
          >
            <HelpCircle className="w-5 h-5" />
          </Link>

          {/* Settings Icon */}
          <Link 
            to={user.role === 'CITIZEN' ? '/citizen/profile' : '/admin/ai-monitoring'} 
            className="p-2 rounded-full text-[#1A202C] hover:text-[#0047BA] hover:bg-white/80 transition"
            title="Settings"
            aria-label="Settings and System Monitoring"
          >
            <Settings className="w-5 h-5" />
          </Link>

          {/* User Profile Switcher (Administrator / User) */}
          <div className="relative pl-2 sm:pl-3" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => setProfileMenuOpen((prev) => !prev)}
              aria-expanded={profileMenuOpen}
              aria-haspopup="menu"
              aria-label="User profile and role menu"
              className="flex items-center gap-3 px-2.5 py-1.5 rounded-xl hover:bg-white/80 focus:outline-none focus:ring-2 focus:ring-[#0047BA]/30 transition cursor-pointer"
            >
              <div className="w-9 h-9 rounded-full ring-2 ring-white shadow-xs bg-[#0047BA] text-white font-bold text-xs flex items-center justify-center shrink-0">
                {(user.name || 'US').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
              </div>
              <div className="hidden sm:block leading-tight text-left">
                <span className="font-bold text-xs text-[#1A202C] block">
                  {user.name || "System Administrator"}
                </span>
                <span className="text-[11px] text-[#64748B] block capitalize">
                  {user.role === 'ADMIN' ? 'Admin' : user.role === 'CITIZEN' ? 'User' : (user.role || 'Admin').toLowerCase().replace('_', ' ')}
                </span>
              </div>
              <ChevronDown className={`w-4 h-4 text-[#64748B] transition-transform duration-150 ${profileMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {profileMenuOpen && (
              <div
                role="menu"
                aria-label="Switch portal role"
                className="absolute right-0 mt-2 w-60 bg-white rounded-2xl shadow-xl border border-slate-200/80 py-2 z-50"
              >
                <div className="px-3.5 py-1.5 border-b border-slate-100">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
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
                        ? 'bg-[#E8F0FE] text-[#0047BA]'
                        : 'text-[#1A202C] hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                        user.role === 'ADMIN' ? 'bg-[#0047BA] text-white' : 'bg-slate-100 text-slate-600'
                      }`}>
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-xs font-bold block">Administrator</span>
                        <span className="text-[11px] text-[#64748B] block">Admin & AI Monitoring</span>
                      </div>
                    </div>
                    {user.role === 'ADMIN' && <Check className="w-4 h-4 text-[#0047BA] shrink-0" />}
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={switchingRole !== null}
                    onClick={() => handleRoleSelect('CITIZEN')}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition cursor-pointer ${
                      user.role === 'CITIZEN'
                        ? 'bg-[#E8F0FE] text-[#0047BA]'
                        : 'text-[#1A202C] hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                        user.role === 'CITIZEN' ? 'bg-[#0047BA] text-white' : 'bg-slate-100 text-slate-600'
                      }`}>
                        <UserIcon className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-xs font-bold block">User</span>
                        <span className="text-[11px] text-[#64748B] block">Citizen Grievance Portal</span>
                      </div>
                    </div>
                    {user.role === 'CITIZEN' && <Check className="w-4 h-4 text-[#0047BA] shrink-0" />}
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
    <header className="sticky top-0 z-40 w-full h-16 bg-white border-b border-[#E2E8F0] px-4 sm:px-6 lg:px-8 shadow-xs flex items-center">
      <div className="w-full max-w-7xl mx-auto flex items-center justify-between gap-4">
        
        {/* Left Section */}
        <div className="flex items-center gap-4 sm:gap-6 shrink-0">
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-xl text-[#64748B] hover:text-[#0047BA] hover:bg-[#F0F4F9] transition lg:hidden"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0047BA] to-[#00368C] p-1 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <GeoCivicLogo className="w-7 h-7" />
            </div>
            <div className="leading-tight">
              <span className="font-heading font-black text-lg text-[#0047BA] tracking-tight block">
                GEO CIVIC
              </span>
              <span className="text-[10px] font-semibold text-[#64748B] tracking-wider uppercase block">
                Civic Redressal
              </span>
            </div>
          </Link>

          <nav className="hidden lg:flex items-center gap-1 ml-2">
            <Link
              to="/admin/dashboard"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg text-[#0047BA] bg-[#E8F0FE] hover:bg-[#D7E4FC] transition"
            >
              Dashboard
            </Link>
            <Link
              to="/knowledge-base"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg text-[#475569] hover:text-[#0047BA] hover:bg-[#F8FAFC] transition"
            >
              Knowledge Base
            </Link>
            <Link
              to="/research"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg text-[#475569] hover:text-[#0047BA] hover:bg-[#F8FAFC] transition"
            >
              Research
            </Link>
            <Link
              to="/ai-assistant"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg text-[#475569] hover:text-[#0047BA] hover:bg-[#F8FAFC] transition flex items-center gap-1"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#00A3E0]" /> AI Assistant
            </Link>
          </nav>
        </div>

        {/* Center: Search Bar */}
        <form onSubmit={handleSearchSubmit} className="flex-1 max-w-sm sm:max-w-md mx-2">
          <div className="relative">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search complaints, ward, or citizen..."
              className="w-full pl-9 pr-4 py-1.5 text-xs sm:text-sm bg-[#F1F5F9] border border-transparent rounded-full text-[#1A202C] placeholder-[#94A3B8] focus:outline-none focus:border-[#0047BA] focus:bg-white transition"
            />
          </div>
        </form>

        {/* Right Section */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <div className="hidden sm:flex items-center gap-0.5 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[10px] font-bold">
            {['en', 'hi', 'or'].map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setPortalLanguage(code)}
                className={`px-1.5 py-0.5 rounded-full uppercase cursor-pointer ${
                  activeLang === code ? 'bg-[#0047BA] text-white' : 'text-[#64748B] hover:text-[#0047BA]'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
          <Link
            to="/public-stats"
            className="hidden md:inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#475569] hover:text-[#0047BA] rounded-full transition"
          >
            <span>Public Stats</span>
          </Link>
          <Link
            to="/help"
            className="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#475569] hover:text-[#0047BA] rounded-full transition"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Help</span>
          </Link>
          <Link
            to="/admin/dashboard"
            className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-bold text-white bg-[#0047BA] hover:bg-[#00368C] rounded-full transition shadow-xs"
          >
            <span>Live Dashboard</span>
          </Link>
          <Link
            to="/login"
            className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-bold text-[#0047BA] bg-[#E8F0FE] hover:bg-[#D7E4FC] rounded-full transition"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Login</span>
          </Link>
        </div>

      </div>
    </header>
  );
};

export default Navbar;
