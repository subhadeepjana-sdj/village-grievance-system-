import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import panchayatHeroBg from '../assets/panchayat-hero-bg.jpg';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  Users,
  Search,
  Bot,
  ShieldCheck,
  LogIn,
  AlertCircle,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Sun,
  Moon,
  Leaf,
} from 'lucide-react';

const DEMO_ACCOUNTS = [
  { role: 'CITIZEN', email: 'citizen@village.gov.in', label: 'Citizen', name: 'Rajesh Kumar', badge: 'User' },
  { role: 'ADMIN', email: 'admin@village.gov.in', label: 'Admin', name: 'Divya Prasad', badge: 'Admin' },
  { role: 'PANCHAYAT_STAFF', email: 'staff@village.gov.in', label: 'Panchayat Staff', name: 'Staff Anjali', badge: 'Triage' },
  { role: 'DEPARTMENT_OFFICIAL', email: 'official@water.gov.in', label: 'Water Officer', name: 'Officer Vikram', badge: 'Dept' },
  { role: 'APPELLATE_OFFICER', email: 'appellate@village.gov.in', label: 'Appellate Authority', name: 'Priya Nair', badge: 'Appeals' },
  { role: 'RESEARCHER', email: 'researcher@village.gov.in', label: 'AI Researcher', name: 'Dr. Sunita Sharma', badge: 'Lab' },
];

const AshokaEmblemSVG = ({ className = 'w-11 h-14' }) => (
  <svg viewBox="0 0 64 82" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
    {/* Lion Capital Silhouette */}
    <path
      d="M32 6C27.5 6 24.5 9.2 24.5 13.5C24.5 16 25.5 18.2 27 19.6V25H37V19.6C38.5 18.2 39.5 16 39.5 13.5C39.5 9.2 36.5 6 32 6ZM21 12.5C17.5 12.5 15 15.2 15 18.8C15 21.8 16.8 24.1 19.2 25H23.5V19.5C22.2 18.4 21.5 16.7 21.5 14.8C21.5 14 21.3 13.2 21 12.5ZM43 12.5C42.7 13.2 42.5 14 42.5 14.8C42.5 16.7 41.8 18.4 40.5 19.5V25H44.8C47.2 24.1 49 21.8 49 18.8C49 15.2 46.5 12.5 43 12.5Z"
      fill="currentColor"
    />
    <path
      d="M21 27.5H43C44.5 27.5 45.5 28.5 45.5 30V36.5C45.5 38 44.5 39 43 39H21C19.5 39 18.5 38 18.5 36.5V30C18.5 28.5 19.5 27.5 21 27.5Z"
      stroke="currentColor"
      strokeWidth="2.2"
    />
    {/* Abacus & Ashoka Chakra */}
    <rect x="15" y="42" width="34" height="10" rx="2" stroke="currentColor" strokeWidth="2.2" />
    <circle cx="32" cy="47" r="3.6" stroke="currentColor" strokeWidth="1.6" />
    <circle cx="22.5" cy="47" r="1.5" fill="currentColor" />
    <circle cx="41.5" cy="47" r="1.5" fill="currentColor" />
    {/* Pedestal Lotus Base */}
    <path d="M18 53C18 57 24 60 32 60C40 60 46 57 46 53H18Z" stroke="currentColor" strokeWidth="2" />
    <rect x="14" y="61.5" width="36" height="3.2" rx="1.5" fill="currentColor" />
    {/* Satyameva Jayate Motto */}
    <text
      x="32"
      y="76"
      textAnchor="middle"
      fill="currentColor"
      fontSize="8.5"
      fontWeight="700"
      fontFamily="sans-serif"
    >
      सत्यमेव जयते
    </text>
  </svg>
);

const CivicCrestLogo = () => (
  <svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-16 h-16 mx-auto" aria-hidden="true">
    {/* Sun / Warm Amber Arc */}
    <path d="M16 40C16 26.745 26.745 16 40 16C53.255 16 64 26.745 64 40" stroke="#F59E0B" strokeWidth="4.5" strokeLinecap="round" />
    {/* Community Family Figures */}
    <circle cx="40" cy="29" r="4" fill="#1E40AF" />
    <path d="M33 43C33 38.5 36.1 35.5 40 35.5C43.9 35.5 47 38.5 47 43V48H33V43Z" fill="#1E40AF" />
    <circle cx="27.5" cy="34.5" r="3" fill="#0EA5E9" />
    <path d="M22.5 45.5C22.5 42 24.8 39.5 27.8 39.5C30 39.5 31.6 40.8 32.3 42.8V48H22.5V45.5Z" fill="#0EA5E9" />
    <circle cx="52.5" cy="34.5" r="3" fill="#0EA5E9" />
    <path d="M47.7 42.8C48.4 40.8 50 39.5 52.2 39.5C55.2 39.5 57.5 42 57.5 45.5V48H47.7V42.8Z" fill="#0EA5E9" />
    {/* Cradle Green Leaves */}
    <path d="M16 44C17 57 26.5 64.5 39 65C32 58 24 51.5 16 44Z" fill="#16A34A" />
    <path d="M64 44C63 57 53.5 64.5 41 65C48 58 56 51.5 64 44Z" fill="#22C55E" />
  </svg>
);

const FEATURE_BADGES = [
  {
    label: 'Submit Complaints',
    icon: Users,
    to: '/submit',
    ring: 'bg-sky-50 border-sky-200 text-sky-600 shadow-sky-400/25',
  },
  {
    label: 'Track Status',
    icon: Search,
    to: '/track',
    ring: 'bg-amber-50 border-amber-200 text-amber-600 shadow-amber-400/25',
  },
  {
    label: 'Get AI Assistance',
    icon: Bot,
    to: '/ai-assistant',
    ring: 'bg-violet-50 border-violet-200 text-violet-600 shadow-violet-400/25',
  },
  {
    label: 'Trusted & Verified',
    icon: ShieldCheck,
    to: '/public-stats',
    ring: 'bg-teal-50 border-teal-200 text-teal-600 shadow-teal-400/25',
  },
];

const LoginPage = () => {
  const [portalMode, setPortalMode] = useState('CITIZEN'); // 'CITIZEN' | 'ADMIN'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [showDemoRoles, setShowDemoRoles] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();

  const redirectByRole = (role) => {
    switch (role) {
      case 'PANCHAYAT_STAFF':
        navigate('/panchayat/dashboard');
        break;
      case 'DEPARTMENT_OFFICIAL':
        navigate('/department/dashboard');
        break;
      case 'ADMIN':
        navigate('/admin/dashboard');
        break;
      case 'APPELLATE_OFFICER':
        navigate('/admin/appeals');
        break;
      case 'RESEARCHER':
        navigate('/research');
        break;
      default:
        navigate('/citizen/dashboard');
        break;
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Please enter your Email or Mobile Number and Password.');
      return;
    }
    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      const data = await login(email.trim(), password, rememberMe);
      toast.success(`Welcome back, ${data.name || 'User'}!`, `Signed in as ${data.role}`);
      redirectByRole(data.role);
    } catch (err) {
      setError(err.response?.data?.detail || 'Invalid credentials. Please verify your email/mobile and password.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = async (demoEmail) => {
    setEmail(demoEmail);
    setPassword('Password123!');
    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      const data = await login(demoEmail, 'Password123!', rememberMe);
      toast.success(`Signed in as ${data.name}`, `${data.role} Workspace`);
      redirectByRole(data.role);
    } catch (err) {
      setError(err.response?.data?.detail || 'Demo sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDigiLockerClick = () => {
    setError('');
    setInfoMessage(
      'DigiLocker / MeriPehchaan SSO requires an official government client ID. Use your registered Email/Mobile above or expand "Quick Demo Access" below to sign in.'
    );
    toast.info('DigiLocker SSO', 'Configure MeriPehchaan OAuth keys or sign in using Email/Password.');
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden flex flex-col justify-between bg-[#EEF5FF] dark:bg-[#050A18] text-slate-900 dark:text-slate-100">
      {/* Scenic Gram Panchayat Hero Backdrop */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-cover bg-center bg-no-repeat transition-opacity duration-300"
        style={{
          backgroundImage: `url(${panchayatHeroBg})`,
          opacity: isDark ? 0.22 : 1,
        }}
      />
      {/* Gentle Daylight Legibility Wash on Left + Top */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-white/85 via-white/55 to-sky-100/30 dark:from-[#050A18]/92 dark:via-[#050A18]/80 dark:to-[#0B132B]/75 pointer-events-none"
      />

      {/* Bottom Violet-Cyan Horizon Accent Curve matching reference UI */}
      <div
        aria-hidden="true"
        className="absolute bottom-0 left-0 right-0 h-16 sm:h-20 bg-gradient-to-r from-violet-700/85 via-indigo-600/75 to-cyan-500/70 pointer-events-none"
        style={{
          clipPath: 'polygon(0 55%, 35% 95%, 100% 35%, 100% 100%, 0% 100%)',
        }}
      />

      {/* Top Right Subtle Light / Dark Theme Toggle */}
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        className="fixed top-4 right-4 z-30 p-2.5 rounded-xl bg-white/85 dark:bg-[#0B132B]/85 backdrop-blur-md border border-slate-200 dark:border-slate-700 shadow-md text-slate-700 dark:text-cyan-300 hover:scale-105 transition cursor-pointer"
      >
        {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-700" />}
      </button>

      {/* Main Split Content Container */}
      <div className="relative z-10 flex-1 w-full max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 py-8 lg:py-10 flex flex-col lg:flex-row items-center justify-between gap-10 lg:gap-14">
        {/* ================= LEFT COLUMN: CIVIC HERO ================= */}
        <motion.div
          initial={{ opacity: 0, x: -16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.45 }}
          className="w-full lg:w-[54%] flex flex-col justify-between space-y-8"
        >
          {/* National Emblem + Portal Header */}
          <div className="flex items-center gap-4 text-slate-800 dark:text-slate-100">
            <AshokaEmblemSVG className="w-12 h-16 text-slate-800 dark:text-slate-100 shrink-0" />
            <div className="h-14 w-[1.5px] bg-slate-500/50 dark:bg-slate-600 shrink-0" />
            <div className="leading-snug">
              <div className="text-lg sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white font-heading">
                Village Grievance
                <br />
                Redressal System
              </div>
              <p className="text-xs sm:text-sm italic font-medium text-slate-600 dark:text-cyan-300 mt-0.5">
                Ask &bull; Grievance &bull; Get It Resolved
              </p>
            </div>
          </div>

          {/* Primary Headline & Subtitle */}
          <div className="space-y-4 pt-2">
            <h1 className="text-4xl sm:text-5xl xl:text-[54px] font-black tracking-tight leading-[1.08] text-slate-900 dark:text-white font-heading">
              Bridging{' '}
              <span className="text-[#2563EB] dark:text-cyan-400">Citizens</span>
              <br />
              and{' '}
              <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-500 bg-clip-text text-transparent">
                Government
              </span>
            </h1>

            <p className="text-sm sm:text-lg font-medium text-slate-700 dark:text-slate-300 max-w-lg leading-relaxed">
              A Smart, Transparent and AI-Powered Platform for Village Grievance Redressal
            </p>
          </div>

          {/* 4 Glowing Feature Badges */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 max-w-lg pt-1">
            {FEATURE_BADGES.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  className="group flex flex-col items-center text-center gap-2 focus:outline-none"
                >
                  <div
                    className={`w-14 h-14 rounded-full border-2 flex items-center justify-center shadow-lg transition-transform duration-200 group-hover:-translate-y-1 group-hover:scale-105 ${item.ring}`}
                  >
                    <Icon className="w-6 h-6" />
                  </div>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 leading-tight group-hover:text-indigo-700 dark:group-hover:text-cyan-300">
                    {item.label.split(' ').slice(0, -1).join(' ')}
                    <br />
                    {item.label.split(' ').slice(-1)[0]}
                  </span>
                </Link>
              );
            })}
          </div>

          {/* Bottom-Left Floating Trust Pill */}
          <div className="pt-2 lg:pt-8">
            <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-white/75 dark:bg-[#0B132B]/80 backdrop-blur-md border border-white/70 dark:border-slate-700/70 shadow-sm text-xs font-semibold text-slate-800 dark:text-slate-200">
              <span className="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 flex items-center justify-center">
                <Leaf className="w-3.5 h-3.5" />
              </span>
              <span>Digital Governance for a Better Tomorrow</span>
            </div>
          </div>
        </motion.div>

        {/* ================= RIGHT COLUMN: LOGIN CARD ================= */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.08 }}
          className="w-full max-w-[440px] shrink-0"
        >
          <div className="rounded-[28px] bg-white/95 dark:bg-[#0B132B]/95 backdrop-blur-xl border border-white/90 dark:border-cyan-500/25 shadow-2xl shadow-slate-900/15 p-6 sm:p-8 space-y-5">
            {/* Civic Crest & Title */}
            <div className="text-center space-y-1.5">
              <CivicCrestLogo />
              <h2 className="text-2xl sm:text-[26px] font-extrabold text-slate-900 dark:text-white tracking-tight pt-1">
                Welcome Back!
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Login to access your account
              </p>
            </div>

            {/* Citizen / User vs Admin Segmented Pill Switcher */}
            <div
              role="tablist"
              aria-label="Select portal login role"
              className="grid grid-cols-2 p-1 rounded-full bg-slate-100 dark:bg-[#111C3D] border border-slate-200/80 dark:border-slate-700/70"
            >
              <button
                type="button"
                role="tab"
                aria-selected={portalMode === 'CITIZEN'}
                onClick={() => {
                  setPortalMode('CITIZEN');
                  setError('');
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  portalMode === 'CITIZEN'
                    ? 'bg-gradient-to-r from-violet-600 via-indigo-500 to-cyan-500 text-white shadow-md shadow-indigo-500/25'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>Citizen / User</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={portalMode === 'ADMIN'}
                onClick={() => {
                  setPortalMode('ADMIN');
                  setError('');
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  portalMode === 'ADMIN'
                    ? 'bg-gradient-to-r from-violet-600 via-indigo-500 to-cyan-500 text-white shadow-md shadow-indigo-500/25'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Admin</span>
              </button>
            </div>

            {/* Alert Banners */}
            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-200 text-xs flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {infoMessage && (
              <div
                role="status"
                className="p-3 rounded-xl bg-cyan-50 dark:bg-cyan-500/15 border border-cyan-200 dark:border-cyan-500/30 text-cyan-900 dark:text-cyan-200 text-xs flex items-start gap-2"
              >
                <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-cyan-600 dark:text-cyan-400" />
                <span>{infoMessage}</span>
              </div>
            )}

            {/* Login Form */}
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Email or Mobile Number */}
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter Email or Mobile Number"
                  autoComplete="username"
                  aria-label="Email or Mobile Number"
                  className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50/70 dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500/40 focus:border-violet-500 transition"
                />
              </div>

              {/* Password */}
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter Password"
                  autoComplete="current-password"
                  aria-label="Password"
                  className="w-full pl-10 pr-10 py-3 rounded-xl bg-slate-50/70 dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500/40 focus:border-violet-500 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {/* Remember Me & Forgot Password */}
              <div className="flex items-center justify-between text-xs pt-0.5">
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-medium select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500 cursor-pointer"
                  />
                  <span>Remember Me</span>
                </label>

                <Link
                  to="/forgot-password"
                  className="font-bold text-violet-600 dark:text-cyan-400 hover:underline"
                >
                  Forgot Password?
                </Link>
              </div>

              {/* Primary Gradient Login Button */}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-500 to-cyan-500 hover:brightness-105 text-white font-bold text-sm sm:text-base shadow-lg shadow-indigo-500/30 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                <span>{loading ? 'Signing in...' : 'Login'}</span>
              </button>
            </form>

            {/* Divider */}
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <div className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
              <span>or</span>
              <div className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
            </div>

            {/* Login with DigiLocker */}
            <button
              type="button"
              onClick={handleDigiLockerClick}
              className="w-full py-2.5 px-4 rounded-xl bg-white dark:bg-[#111C3D] border border-slate-300 dark:border-slate-700 hover:border-cyan-500 hover:bg-slate-50 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-100 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2.5 transition cursor-pointer shadow-2xs"
            >
              <AshokaEmblemSVG className="w-4 h-5 text-slate-700 dark:text-slate-200" />
              <span>Login with DigiLocker</span>
            </button>

            {/* Register Link */}
            <div className="text-center text-xs text-slate-600 dark:text-slate-400 pt-1">
              Don&apos;t have an account?{' '}
              <Link
                to="/register"
                className="font-bold text-violet-600 dark:text-cyan-400 hover:underline"
              >
                Register Here
              </Link>
            </div>

            {/* Discreet Quick Demo Access Drawer */}
            <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowDemoRoles((p) => !p)}
                className="w-full flex items-center justify-center gap-1.5 py-1 text-[11px] font-bold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-cyan-300 transition cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-cyan-500" />
                <span>Quick Demo Access ({portalMode === 'ADMIN' ? 'Admin / Officers' : 'Citizen / All Roles'})</span>
                {showDemoRoles ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {showDemoRoles && (
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      disabled={loading}
                      onClick={() => handleQuickLogin(acc.email)}
                      className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111C3D] hover:border-cyan-500/60 text-left flex items-center justify-between gap-1.5 transition cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-slate-900 dark:text-white truncate">{acc.label}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{acc.name}</div>
                      </div>
                      <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-indigo-50 text-indigo-700 dark:bg-cyan-500/15 dark:text-cyan-300 shrink-0">
                        {acc.badge}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
};

export default LoginPage;
