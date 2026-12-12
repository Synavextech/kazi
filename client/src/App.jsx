import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { wsClient } from './lib/wsClient';
import { useScreenTracker } from './lib/useScreenTracker';
import { useAuthStore } from './store/useAuthStore';
import { useDashboardStore } from './store/useDashboardStore';
import { useChatStore } from './store/useChatStore';
import { useNotificationStore } from './store/useNotificationStore';
import { TopNav } from './components/layout/TopNav';
import { Footer } from './components/layout/Footer';
import { LiveChatWidget } from './components/chat/LiveChatWidget';
import { PwaInstallBanner } from './components/pwa/PwaInstallBanner';
import { CookieConsentBanner } from './components/common/CookieConsentBanner';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { ProfilePage } from './pages/ProfilePage';
import { HiringPage } from './pages/HiringPage';
import { TravelServicesPage } from './pages/TravelServicesPage';
import { FaqPage } from './pages/FaqPage';
import { LegalPage } from './pages/LegalPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';

export default function App() {
  const authenticated = useAuthStore((s) => s.authenticated);
  const checkAuth = useAuthStore((s) => s.checkAuth);
  const refreshProfile = useAuthStore((s) => s.refreshProfile);

  // Passive background screen-data tracking synced to Redis over uWebSockets.js
  useScreenTracker();

  useEffect(() => {
    if (authenticated) {
      useNotificationStore.getState().fetchNotifications();
    } else {
      useNotificationStore.getState().reset();
    }
  }, [authenticated]);

  useEffect(() => {
    checkAuth();
    wsClient.connect();

    const unsubs = [
      wsClient.on('ws:status', ({ connected }) => {
        useDashboardStore.getState().setWsConnected(connected);
        if (connected) {
          useChatStore.getState().rejoinActiveThreadOnReconnect();
        }
      }),
      wsClient.on('job:created', (p) => useDashboardStore.getState().handleJobCreated(p)),
      wsClient.on('job:updated', (p) => useDashboardStore.getState().handleJobUpdated(p)),
      wsClient.on('job:deleted', (p) => useDashboardStore.getState().handleJobDeleted(p)),
      wsClient.on('hiring:new', (p) => useDashboardStore.getState().handleNewHiring(p)),
      wsClient.on('application:updated', () => {
        const auth = useAuthStore.getState();
        if (auth.authenticated && auth.user?.role === 'applicant') {
          useDashboardStore.getState().refreshJobsAndMatched();
        }
      }),
      wsClient.on('interview:scheduled', () => {
        if (useAuthStore.getState().user?.role === 'applicant') {
          useDashboardStore.getState().refreshMyInterviews();
        }
      }),
      wsClient.on('interview:updated', () => {
        if (useAuthStore.getState().user?.role === 'applicant') {
          useDashboardStore.getState().refreshMyInterviews();
        }
      }),
      wsClient.on('kyc:updated', () => {
        refreshProfile();
        useNotificationStore.getState().fetchNotifications();
      }),
      wsClient.on('notification:new', (p) => useNotificationStore.getState().handleIncomingNotification(p)),
      wsClient.on('chat:joined', (p) => useChatStore.getState().handleJoined(p)),
      wsClient.on('chat:message', (p) => useChatStore.getState().handleIncomingMessage(p)),
      wsClient.on('chat:typing', (p) => useChatStore.getState().handleTyping(p)),
      wsClient.on('chat:completed', (p) => useChatStore.getState().handleThreadCompleted(p)),
      wsClient.on('chat:error', (p) => useChatStore.getState().handleChatError(p)),
      wsClient.on('error', (p) => useChatStore.getState().handleChatError(p))
    ];

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [checkAuth, refreshProfile]);

  return (
    <div className="flex min-h-screen flex-col bg-main text-primary">
      <TopNav />
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/hiring" element={<HiringPage />} />
          <Route path="/travel-services" element={<TravelServicesPage />} />
          <Route path="/faq" element={<FaqPage />} />
          <Route path="/privacy-policy" element={<LegalPage policy="privacy" />} />
          <Route path="/cookie-policy" element={<LegalPage policy="cookies" />} />
          <Route path="/terms" element={<LegalPage policy="terms" />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRoles={['applicant']}>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute allowedRoles={['applicant', 'employer', 'admin']}>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Footer />
      <LiveChatWidget />
      <PwaInstallBanner />
      <CookieConsentBanner />
    </div>
  );
}
