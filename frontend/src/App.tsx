import React, { Suspense, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ThemeProvider } from './context/ThemeContext';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import Footer from './components/Footer';
import ErrorBoundary from './components/common/ErrorBoundary';
import OfflineBanner from './components/common/OfflineBanner';
import CivicSkeleton from './components/common/CivicSkeleton';

// Code-split pages using dynamic imports
const LandingPage = React.lazy(() => import('./pages/LandingPage'));
const LoginPage = React.lazy(() => import('./pages/LoginPage'));
const RegisterPage = React.lazy(() => import('./pages/RegisterPage'));
const CitizenDashboard = React.lazy(() => import('./pages/CitizenDashboard'));
const SubmitComplaintPage = React.lazy(() => import('./pages/SubmitComplaintPage'));
const TrackComplaintPage = React.lazy(() => import('./pages/TrackComplaintPage'));
const AiAssistantPage = React.lazy(() => import('./pages/AiAssistantPage'));
const KnowledgeBasePage = React.lazy(() => import('./pages/KnowledgeBasePage'));
const PanchayatDashboard = React.lazy(() => import('./pages/PanchayatDashboard'));
const DepartmentDashboard = React.lazy(() => import('./pages/DepartmentDashboard'));
const AdminDashboard = React.lazy(() => import('./pages/AdminDashboard'));
const ResearchDashboard = React.lazy(() => import('./pages/ResearchDashboard'));
const CitizenServicesPage = React.lazy(() => import('./pages/citizen/CitizenServicesPage'));
const MyAppealsPage = React.lazy(() => import('./pages/citizen/MyAppealsPage'));
const CitizenNotificationsPage = React.lazy(() => import('./pages/citizen/CitizenNotificationsPage'));
const FeedbackHistoryPage = React.lazy(() => import('./pages/citizen/FeedbackHistoryPage'));
const ProfileSettingsPage = React.lazy(() => import('./pages/citizen/ProfileSettingsPage'));
const ComplaintDetailPage = React.lazy(() => import('./pages/ComplaintDetailPage'));
const AppealsManagementPage = React.lazy(() => import('./pages/admin/AppealsManagementPage'));
const OfficersDirectoryPage = React.lazy(() => import('./pages/admin/OfficersDirectoryPage'));
const AIMonitoringPage = React.lazy(() => import('./pages/admin/AIMonitoringPage'));
const LiveMonitoringPage = React.lazy(() => import('./pages/admin/LiveMonitoringPage'));
const ReportsAnalyticsPage = React.lazy(() => import('./pages/admin/ReportsAnalyticsPage'));
const PlatformSettingsPage = React.lazy(() => import('./pages/admin/PlatformSettingsPage'));
const NotificationsPage = React.lazy(() => import('./pages/admin/NotificationsPage'));
const HelpCenterPage = React.lazy(() => import('./pages/HelpCenterPage'));
const ForgotPasswordPage = React.lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = React.lazy(() => import('./pages/ResetPasswordPage'));
const PublicStatisticsPage = React.lazy(() => import('./pages/PublicStatisticsPage'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function HomeGate() {
  const { user } = useAuth();
  if (!user) {
    return <LoginPage />;
  }
  switch (user.role) {
    case 'CITIZEN':
      return <Navigate to="/citizen/dashboard" replace />;
    case 'PANCHAYAT_STAFF':
      return <Navigate to="/panchayat/dashboard" replace />;
    case 'DEPARTMENT_OFFICIAL':
      return <Navigate to="/department/dashboard" replace />;
    case 'APPELLATE_OFFICER':
      return <Navigate to="/admin/appeals" replace />;
    case 'RESEARCHER':
      return <Navigate to="/research" replace />;
    default:
      return <AdminDashboard />;
  }
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  return (
    <Suspense fallback={<CivicSkeleton />}>
      <Routes>
        {/* Entry Root Route: Shows Login Page when unauthenticated, role dashboard when logged in */}
        <Route path="/" element={<HomeGate />} />
        <Route path="/overview" element={<HomeGate />} />
        <Route path="/dashboard" element={<HomeGate />} />

        {/* Auth Routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        {/* Public / Shared Redressal & Help Routes */}
        <Route path="/landing" element={<LandingPage />} />
        <Route path="/help" element={<HelpCenterPage />} />
        <Route path="/faq" element={<HelpCenterPage />} />
        <Route path="/contact" element={<HelpCenterPage />} />
        <Route path="/public-stats" element={<PublicStatisticsPage />} />
        <Route path="/knowledge-base" element={<KnowledgeBasePage />} />
        <Route path="/admin/knowledge-base" element={<Navigate to="/knowledge-base" replace />} />
        <Route path="/track" element={<TrackComplaintPage />} />
        <Route path="/submit" element={<SubmitComplaintPage />} />
        <Route path="/ai-assistant" element={<AiAssistantPage />} />

        {/* Protected Admin / Operations / Research Routes */}
        <Route path="/admin/dashboard" element={<RequireAuth><AdminDashboard /></RequireAuth>} />
        <Route path="/admin-dashboard" element={<RequireAuth><AdminDashboard /></RequireAuth>} />
        <Route path="/admin/live-monitoring" element={<RequireAuth><LiveMonitoringPage /></RequireAuth>} />
        <Route path="/admin/complaints" element={<RequireAuth><PanchayatDashboard /></RequireAuth>} />
        <Route path="/admin/reports" element={<RequireAuth><ReportsAnalyticsPage /></RequireAuth>} />
        <Route path="/admin/settings" element={<RequireAuth><PlatformSettingsPage /></RequireAuth>} />
        <Route path="/research" element={<RequireAuth><ResearchDashboard /></RequireAuth>} />
        <Route path="/research/dashboard" element={<RequireAuth><ResearchDashboard /></RequireAuth>} />
        <Route path="/admin/ai-monitoring" element={<RequireAuth><AIMonitoringPage /></RequireAuth>} />
        <Route path="/admin/notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />
        <Route path="/notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />
        <Route path="/admin/appeals" element={<RequireAuth><AppealsManagementPage /></RequireAuth>} />
        <Route path="/admin/officers" element={<RequireAuth><OfficersDirectoryPage /></RequireAuth>} />
        <Route path="/admin/complaints/:id" element={<RequireAuth><ComplaintDetailPage /></RequireAuth>} />
        <Route path="/panchayat/dashboard" element={<RequireAuth><PanchayatDashboard /></RequireAuth>} />
        <Route path="/department/dashboard" element={<RequireAuth><DepartmentDashboard /></RequireAuth>} />

        {/* Protected Citizen Portal Routes */}
        <Route path="/citizen/dashboard" element={<RequireAuth><CitizenDashboard /></RequireAuth>} />
        <Route path="/citizen/complaints/new" element={<RequireAuth><SubmitComplaintPage /></RequireAuth>} />
        <Route path="/citizen/complaints/:id" element={<RequireAuth><ComplaintDetailPage /></RequireAuth>} />
        <Route path="/citizen/appeals" element={<RequireAuth><MyAppealsPage /></RequireAuth>} />
        <Route path="/citizen/notifications" element={<RequireAuth><CitizenNotificationsPage /></RequireAuth>} />
        <Route path="/citizen/feedback" element={<RequireAuth><FeedbackHistoryPage /></RequireAuth>} />
        <Route path="/citizen/profile" element={<RequireAuth><ProfileSettingsPage /></RequireAuth>} />
        <Route path="/citizen/ai-assistant" element={<RequireAuth><AiAssistantPage /></RequireAuth>} />
        <Route path="/citizen/services" element={<RequireAuth><CitizenServicesPage /></RequireAuth>} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

function AppContent() {
  const { user } = useAuth();
  const location = useLocation();
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('civic_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('civic_sidebar_collapsed', String(next));
      } catch {
        // ignore storage error
      }
      return next;
    });
  };

  const isAuthPagePath =
    ['/login', '/register', '/forgot-password', '/reset-password'].includes(location.pathname) ||
    (!user && ['/', '/overview', '/dashboard'].includes(location.pathname));

  // Full-bleed Auth screen without distracting chrome
  if (isAuthPagePath) {
    return (
      <div className="min-h-screen flex flex-col">
        <OfflineBanner />
        <ErrorBoundary>
          <AppRoutes />
        </ErrorBoundary>
      </div>
    );
  }

  // Authenticated SaaS shell with collapsible left sidebar
  if (user) {
    return (
      <div className="min-h-screen flex bg-[#F4F7FB] dark:bg-[#050A18] text-slate-900 dark:text-slate-100 transition-colors">
        <Sidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebar}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />
        <div className="flex-1 flex flex-col min-w-0">
          <OfflineBanner />
          <Navbar
            sidebarCollapsed={sidebarCollapsed}
            onToggleSidebar={toggleSidebar}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          />
          <main className="flex-1 overflow-x-hidden px-4 sm:px-6 lg:px-8 py-5 pb-12">
            <ErrorBoundary>
              <AppRoutes />
            </ErrorBoundary>
          </main>
        </div>
      </div>
    );
  }

  // Public visitor layout for public feature pages (/track, /ai-assistant, /public-stats, etc.)
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#050A18] text-slate-900 dark:text-slate-100 transition-colors">
      <OfflineBanner />
      <Navbar />
      <main className="flex-1 px-4 sm:px-6 lg:px-8 py-8">
        <ErrorBoundary>
          <AppRoutes />
        </ErrorBoundary>
      </main>
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <Router>
              <AppContent />
            </Router>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
