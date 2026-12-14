import { lazy, Suspense, type ReactNode } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import useAuthStore from './store/authStore';

const MainLayout = lazy(() => import('./layouts/MainLayout'));
const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const LiveSession = lazy(() => import('./pages/LiveSession'));
const Announcements = lazy(() => import('./pages/Announcements'));
const AdminStats = lazy(() => import('./pages/AdminStats'));
const AdminUsers = lazy(() => import('./pages/AdminUsers'));
const AdminCourses = lazy(() => import('./pages/AdminCourses'));
const AcademicStructure = lazy(() => import('./pages/AcademicStructure'));
const AttendanceArchive = lazy(() => import('./pages/AttendanceArchive'));
const CourseArchiveDetails = lazy(() => import('./pages/CourseArchiveDetails'));
const CourseManage = lazy(() => import('./pages/CourseManage'));
const AssistantPage = lazy(() => import('./pages/AssistantPage'));
const Settings = lazy(() => import('./pages/Settings'));
const SecurityCenter = lazy(() => import('./pages/SecurityCenter'));
const BackupCenter = lazy(() => import('./pages/BackupCenter'));
const SecurityAlerts = lazy(() => import('./pages/SecurityAlerts'));
const DeviceSecurityCases = lazy(() => import('./pages/DeviceSecurityCases'));
const DeviceChangeRequests = lazy(() => import('./pages/DeviceChangeRequests'));

function RequireRole({ roles, children }: { roles: string[]; children: ReactNode }) {
  const role = useAuthStore(s => s.user?.role);
  if (!role || !roles.includes(role)) {
    return <Navigate to="/app/dashboard" replace />;
  }
  return <>{children}</>;
}

export default function AppRoutes() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <Routes>
        <Route path="/" element={<Navigate to="/app/dashboard" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/app" element={<MainLayout />}>
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="session/:sessionId" element={<LiveSession />} />
          <Route path="courses/:courseId/manage" element={<CourseManage />} />
          <Route path="announcements" element={<Announcements />} />
          <Route path="users" element={<RequireRole roles={['Admin']}><AdminUsers /></RequireRole>} />
          <Route path="stats" element={<RequireRole roles={['Admin']}><AdminStats /></RequireRole>} />
          <Route path="courses" element={<RequireRole roles={['Admin']}><AdminCourses /></RequireRole>} />
          <Route path="academic" element={<RequireRole roles={['Admin']}><AcademicStructure /></RequireRole>} />
          <Route path="archive" element={<AttendanceArchive />} />
          <Route path="archive/:id" element={<CourseArchiveDetails />} />
          <Route path="assistant" element={<AssistantPage />} />
          <Route path="settings" element={<Settings />} />
          <Route path="security" element={<RequireRole roles={['Admin']}><SecurityCenter /></RequireRole>} />
          <Route path="security/alerts" element={<RequireRole roles={['Admin']}><SecurityAlerts /></RequireRole>} />
          <Route path="security/devices" element={<RequireRole roles={['Admin']}><DeviceSecurityCases /></RequireRole>} />
          <Route path="security/device-changes" element={<RequireRole roles={['Admin']}><DeviceChangeRequests /></RequireRole>} />
          <Route path="backups" element={<RequireRole roles={['Admin']}><BackupCenter /></RequireRole>} />
        </Route>
        <Route path="*" element={<Navigate to="/app/dashboard" replace />} />
      </Routes>
    </Suspense>
  );
}
