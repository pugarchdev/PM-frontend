/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { Routes, Route, useNavigate, useLocation, useParams, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { TopNav } from './components/TopNav.tsx';
import { BottomNav } from './components/BottomNav.tsx';
import type { NavTab } from './components/BottomNav.tsx';
import { NotificationsModal } from './components/NotificationsModal.tsx';
import { GlobalReminderPopup } from './components/GlobalReminderPopup.tsx';
import { AuthView } from './views/AuthView.tsx';
import { AlertsView } from './views/AlertsView.tsx';
import { ProjectsView } from './views/ProjectsView.tsx';
import { ProjectDetailView } from './views/ProjectDetailView.tsx';
import { IssuesView } from './views/IssuesView.tsx';
import { WorkloadView } from './views/WorkloadView.tsx';
import { ChatView } from './views/ChatView.tsx';
import { CalendarView } from './views/CalendarView.tsx';
import { UserManagementView } from './views/UserManagementView.tsx';
import { UserDetailView } from './views/UserDetailView.tsx';
import { ProfileView } from './views/ProfileView.tsx';
import { SettingsView } from './views/SettingsView.tsx';
import { EmployeeCornerView } from './views/EmployeeCornerView.tsx';
import { SuperAdminCompaniesView } from './views/SuperAdminCompaniesView.tsx';
import pugLogo from './assets/pugarch-logo.png';
import { getSocket } from './lib/socket.ts';
import { apiFetch } from './lib/api.ts';
import { useBadgesQuery, useNotificationUnreadCountQuery, queryKeys } from './lib/queries.ts';
import { queryClient } from './lib/queryClient.ts';

// Map URL pathnames to NavTab values
const pathToTab: Record<string, NavTab> = {
  '/dashboard': 'alerts',
  '/alerts': 'alerts',
  '/projects': 'projects',
  '/issues': 'issues',
  '/workload': 'workload',
  '/chat': 'chat',
  '/employee-corner': 'employee-corner',
};

const tabToPath: Record<NavTab, string> = {
  alerts: '/dashboard',
  projects: '/projects',
  issues: '/issues',
  workload: '/workload',
  chat: '/chat',
  'employee-corner': '/employee-corner',
};

// ─── Loading Screen ──────────────────────────────────────────────────────────
function LoadingScreen() {
  return (
    <div className="min-h-screen bg-canvas flex flex-col items-center justify-center space-y-4">
      <img
        src={pugLogo}
        alt="PugArch"
        className="h-16 w-auto object-contain animate-pulse"
        style={{ mixBlendMode: 'multiply' }}
      />
      <p className="font-display text-sm font-semibold text-muted tracking-wide">
        Loading PugArch Projects...
      </p>
    </div>
  );
}

// ─── Route Guards ────────────────────────────────────────────────────────────

// 1. Protected Route: Requires authentication and completed signup
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { currentUser, isInitialLoading } = useAuth();
  const location = useLocation();

  if (isInitialLoading) {
    return <LoadingScreen />;
  }

  if (!currentUser || currentUser.isSignupCompleted === false) {
    // Preserve intended destination path in state
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

// 2. HR/CEO Protected Route: Requires CEO executive privileges
function CEOProtectedRoute({ children }: { children: React.ReactNode }) {
  const { currentUser, isCEO, isInitialLoading } = useAuth();
  const location = useLocation();

  if (isInitialLoading) {
    return <LoadingScreen />;
  }

  if (!currentUser || currentUser.isSignupCompleted === false) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!isCEO) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

// 2b. Reusable Permission Protected Route: Requires specific permission or bypass
function PermissionProtectedRoute({
  permission,
  children,
}: {
  permission: string;
  children: React.ReactNode;
}) {
  const { currentUser, isInitialLoading, hasPermission } = useAuth();
  const location = useLocation();

  if (isInitialLoading) {
    return <LoadingScreen />;
  }

  if (!currentUser || currentUser.isSignupCompleted === false) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!hasPermission(permission)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

// 3. Public Only Route: Redirects already-authenticated users to their dashboard
function PublicOnlyRoute({ children }: { children: React.ReactNode }) {
  const { currentUser, isInitialLoading } = useAuth();
  const location = useLocation();

  if (isInitialLoading) {
    return <LoadingScreen />;
  }

  if (currentUser && currentUser.isSignupCompleted) {
    if (currentUser.isSuperAdmin) {
      return <Navigate to="/super-admin/companies" replace />;
    }
    const fromPath = (location.state as any)?.from?.pathname;
    const destination =
      fromPath && !fromPath.startsWith('/super-admin') ? fromPath : '/dashboard';
    return <Navigate to={destination} replace />;
  }

  return <>{children}</>;
}

// ─── Project Detail Page ─────────────────────────────────────────────────────
function ProjectDetailPage({
  onSelectProject,
  mainScrollRef,
}: {
  onSelectProject: (id: string, tab?: string) => void;
  mainScrollRef: React.RefObject<HTMLElement>;
}) {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const initialTab = (location.state as { initialTab?: string } | null)?.initialTab ?? 'phases';

  const scrollToTop = () => {
    if (mainScrollRef.current) mainScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!projectId) return <Navigate to="/projects" replace />;

  return (
    <ProjectDetailView
      projectId={projectId}
      initialTab={initialTab}
      onBack={() => {
        navigate('/projects');
        scrollToTop();
      }}
    />
  );
}

// ─── Calendar Page ────────────────────────────────────────────────────────────
function CalendarPage({
  onSelectProject,
  mainScrollRef,
}: {
  onSelectProject: (id: string, tab?: string) => void;
  mainScrollRef: React.RefObject<HTMLElement>;
}) {
  const navigate = useNavigate();
  const scrollToTop = () => {
    if (mainScrollRef.current) mainScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  return (
    <CalendarView
      onSelectProject={(id, tab) => {
        onSelectProject(id, tab);
        navigate(`/projects/${id}`);
        scrollToTop();
      }}
      onBack={() => {
        navigate('/dashboard');
        scrollToTop();
      }}
    />
  );
}

// ─── Authenticated Application Shell ─────────────────────────────────────────
function AuthenticatedLayout() {
  const { currentUser, isSuperAdmin } = useAuth();
  const isEmployeeCornerEnabled = Boolean(
    currentUser && !isSuperAdmin && currentUser.company?.employeeCornerEnabled === true
  );
  const navigate = useNavigate();
  const location = useLocation();

  const [alertsBadge, setAlertsBadge] = useState<number>(0);
  const [criticalIssuesBadge, setCriticalIssuesBadge] = useState<number>(0);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const mainScrollRef = useRef<HTMLElement>(null);

  const scrollToTop = () => {
    if (mainScrollRef.current) mainScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Derive active bottom tab from current URL
  const currentPath = location.pathname;
  const isProjectDetail = currentPath.startsWith('/projects/');
  const activeTab: NavTab = isProjectDetail
    ? 'projects'
    : pathToTab[currentPath] ?? 'alerts';

  // Lightweight unread notification count for top brand bar (tenant users only)
  const { data: unreadCountData } = useNotificationUnreadCountQuery(
    isSuperAdmin ? undefined : currentUser?.id
  );
  const unreadNotificationsCount = unreadCountData?.unreadCount ?? 0;

  // Real-time notification updates (tenant users only)
  useEffect(() => {
    if (!currentUser || isSuperAdmin) return;
    const socket = getSocket(currentUser.id);
    const handleNewNotification = () => {
      queryClient.invalidateQueries({ queryKey: ['notification-unread-count', currentUser.id] });
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications(currentUser.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.badges(currentUser.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.alerts(currentUser.id) });
    };
    socket.on('notification:new', handleNewNotification);
    return () => {
      socket.off('notification:new', handleNewNotification);
    };
  }, [currentUser, isSuperAdmin]);

  // TanStack Query for badge counts (tenant users only)
  const { data: badgesData } = useBadgesQuery(isSuperAdmin ? undefined : currentUser?.id);

  useEffect(() => {
    if (badgesData) {
      setAlertsBadge(badgesData.alertsBadge || 0);
      setCriticalIssuesBadge(badgesData.criticalIssuesBadge || 0);
    }
  }, [badgesData]);

  const handleTabChange = (tab: NavTab) => {
    navigate(tabToPath[tab]);
    scrollToTop();
  };

  const handleSelectProject = (projectId: string, initialTab: string = 'phases') => {
    setIsNotificationsOpen(false);
    navigate(`/projects/${projectId}`, { state: { initialTab } });
    scrollToTop();
  };

  const handleShowCalendar = () => {
    setIsNotificationsOpen(false);
    navigate('/calendar');
    scrollToTop();
  };

  if (isSuperAdmin) {
    return (
      <div className="h-[100dvh] overflow-hidden sm:h-auto sm:min-h-screen sm:overflow-visible bg-canvas text-ink flex flex-col antialiased selection:bg-accent-soft selection:text-accent">
        <TopNav />
        <main
          ref={mainScrollRef}
          className="flex-1 w-full overflow-y-auto overflow-x-hidden sm:overflow-visible"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-12">
            <Routes>
              <Route path="/super-admin/companies" element={<SuperAdminCompaniesView />} />
              <Route path="/settings" element={<SettingsView />} />
              <Route path="*" element={<Navigate to="/super-admin/companies" replace />} />
            </Routes>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] overflow-hidden sm:h-auto sm:min-h-screen sm:overflow-visible bg-canvas text-ink flex flex-col antialiased selection:bg-accent-soft selection:text-accent">
      {/* Fixed Top Brand & Auth Bar */}
      <TopNav
        onOpenNotifications={() => setIsNotificationsOpen(true)}
        onOpenCalendar={handleShowCalendar}
        unreadCount={unreadNotificationsCount}
      />

      {/* Main Screen Container */}
      <main
        ref={mainScrollRef}
        className="flex-1 w-full overflow-y-auto overflow-x-hidden sm:overflow-visible"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-24 sm:pb-28">
          <Routes>
            {/* Default root redirects to /dashboard */}
            <Route path="/" element={<Navigate to="/dashboard" replace />} />

            {/* Legacy alias redirect */}
            <Route path="/alerts" element={<Navigate to="/dashboard" replace />} />

            {/* Authenticated Application Routes */}
            <Route
              path="/dashboard"
              element={
                <AlertsView
                  onSelectProject={handleSelectProject}
                  onShowCalendar={handleShowCalendar}
                />
              }
            />
            <Route
              path="/projects"
              element={<ProjectsView onSelectProject={handleSelectProject} />}
            />
            <Route
              path="/projects/:projectId"
              element={
                <ProjectDetailPage
                  onSelectProject={handleSelectProject}
                  mainScrollRef={mainScrollRef}
                />
              }
            />
            <Route
              path="/issues"
              element={<IssuesView onSelectProject={handleSelectProject} />}
            />
            <Route path="/workload" element={<WorkloadView />} />
            <Route path="/chat" element={<ChatView />} />
            <Route
              path="/calendar"
              element={
                <CalendarPage
                  onSelectProject={handleSelectProject}
                  mainScrollRef={mainScrollRef}
                />
              }
            />
            <Route path="/profile" element={<ProfileView />} />
            <Route path="/settings" element={<SettingsView />} />
            <Route
              path="/employee-corner"
              element={
                isEmployeeCornerEnabled ? (
                  <EmployeeCornerView />
                ) : (
                  <Navigate to="/dashboard" replace />
                )
              }
            />
            <Route
              path="/notifications"
              element={
                <AlertsView
                  onSelectProject={handleSelectProject}
                  onShowCalendar={handleShowCalendar}
                />
              }
            />

            {/* User Management Protected Routes (governed dynamically by 'add_user' permission) */}
            <Route
              path="/users"
              element={
                <PermissionProtectedRoute permission="add_user">
                  <UserManagementView />
                </PermissionProtectedRoute>
              }
            />
            <Route
              path="/users/register"
              element={
                <PermissionProtectedRoute permission="add_user">
                  <UserManagementView />
                </PermissionProtectedRoute>
              }
            />
            <Route
              path="/users/pending"
              element={
                <PermissionProtectedRoute permission="add_user">
                  <UserManagementView />
                </PermissionProtectedRoute>
              }
            />
            <Route
              path="/users/hierarchy"
              element={
                <PermissionProtectedRoute permission="add_user">
                  <UserManagementView />
                </PermissionProtectedRoute>
              }
            />
            <Route
              path="/users/:id"
              element={
                <PermissionProtectedRoute permission="add_user">
                  <UserDetailView />
                </PermissionProtectedRoute>
              }
            />

            {/* Fallback to dashboard */}
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </div>
      </main>

      {/* Fixed Bottom 5-Tab Navigation */}
      <BottomNav
        activeTab={activeTab}
        onTabChange={handleTabChange}
        alertsCount={alertsBadge}
        criticalIssuesCount={criticalIssuesBadge}
      />

      {/* Real-time Notifications Drawer */}
      <NotificationsModal
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        onSelectProject={handleSelectProject}
      />

      {/* Global Timed Reminder Alert Popup */}
      <GlobalReminderPopup />
    </div>
  );
}

// ─── Main Route Switcher ─────────────────────────────────────────────────────
function AppRoutes() {
  return (
    <Routes>
      {/* Public Authentication Routes */}
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <AuthView />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/signup"
        element={
          <PublicOnlyRoute>
            <AuthView />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <PublicOnlyRoute>
            <AuthView />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/reset-password"
        element={
          <PublicOnlyRoute>
            <AuthView />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/verify-account"
        element={
          <PublicOnlyRoute>
            <AuthView />
          </PublicOnlyRoute>
        }
      />

      {/* Protected Application Workspace */}
      <Route
        path="/*"
        element={
          <ProtectedRoute>
            <AuthenticatedLayout />
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
