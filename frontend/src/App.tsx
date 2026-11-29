import React, { Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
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

function AppRoutes() {
  return (
    <Suspense fallback={<CivicSkeleton />}>
      <Routes>
        {/* Primary Dashboard Route */}
        <Route path="/" element={<AdminDashboard />} />
        <Route path="/overview" element={<AdminDashboard />} />
        <Route path="/dashboard" element={<AdminDashboard />} />
        <Route path="/admin/dashboard" element={<AdminDashboard />} />
        <Route path="/admin-dashboard" element={<AdminDashboard />} />

        {/* Public / Landing & Auth */}
        <Route path="/landing" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/help" element={<HelpCenterPage />} />
        <Route path="/faq" element={<HelpCenterPage />} />
        <Route path="/contact" element={<HelpCenterPage />} />
        <Route path="/public-stats" element={<PublicStatisticsPage />} />
        
        {/* Functional Redressal & Knowledge Pages */}
        <Route path="/knowledge-base" element={<KnowledgeBasePage />} />
        <Route path="/track" element={<TrackComplaintPage />} />
        <Route path="/submit" element={<SubmitComplaintPage />} />
        <Route path="/ai-assistant" element={<AiAssistantPage />} />
        <Route path="/research" element={<ResearchDashboard />} />
        <Route path="/admin/ai-monitoring" element={<AIMonitoringPage />} />
        <Route path="/admin/notifications" element={<NotificationsPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/admin/appeals" element={<AppealsManagementPage />} />
        <Route path="/admin/officers" element={<OfficersDirectoryPage />} />
        <Route path="/admin/complaints/:id" element={<ComplaintDetailPage />} />

        {/* Specialized Dashboards */}
        <Route path="/citizen/dashboard" element={<CitizenDashboard />} />
        <Route path="/citizen/complaints/new" element={<SubmitComplaintPage />} />
        <Route path="/citizen/complaints/:id" element={<ComplaintDetailPage />} />
        <Route path="/citizen/appeals" element={<MyAppealsPage />} />
        <Route path="/citizen/notifications" element={<CitizenNotificationsPage />} />
        <Route path="/citizen/feedback" element={<FeedbackHistoryPage />} />
        <Route path="/citizen/profile" element={<ProfileSettingsPage />} />
        <Route path="/citizen/ai-assistant" element={<AiAssistantPage />} />
        <Route path="/citizen/services" element={<CitizenServicesPage />} />
        <Route path="/panchayat/dashboard" element={<PanchayatDashboard />} />
        <Route path="/department/dashboard" element={<DepartmentDashboard />} />
        <Route path="/research/dashboard" element={<ResearchDashboard />} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

function AppContent() {
  const { user } = useAuth();

  // If user is authenticated, render with full-height left sidebar matching reference UI
  if (user) {
    return (
      <div className="min-h-screen flex bg-[#F0F4F9] text-[#1A202C]">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <OfflineBanner />
          <Navbar />
          <main className="flex-1 overflow-x-hidden px-6 lg:px-8 pb-10">
            <ErrorBoundary>
              <AppRoutes />
            </ErrorBoundary>
          </main>
        </div>
      </div>
    );
  }

  // Public visitor layout: full-width top navbar and centered container main
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#1A202C]">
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
      <AuthProvider>
        <ToastProvider>
          <Router>
            <AppContent />
          </Router>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
