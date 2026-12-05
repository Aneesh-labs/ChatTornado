import { lazy, Suspense, useEffect } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "./Components/ProtectedRoute";
import ErrorBoundary from "./Components/ErrorBoundary";

import Login from "./Pages/Login";
import DashboardLayout from "./Pages/Dashboard/DashboardLayout";
import Home from "./Pages/Dashboard/Home";
import Messages from "./Pages/Dashboard/Messages";
import { setupPanicKeyListener } from "./utils/panicKey";
import { setupNativeMobileIntegration } from "./utils/nativeMobileIntegration";

const Profile = lazy(() => import("./Pages/Dashboard/Profile"));
const Settings = lazy(() => import("./Pages/Dashboard/Settings"));
const Insights = lazy(() => import("./Pages/Dashboard/Insights"));
const Arcade = lazy(() => import("./Pages/Dashboard/Arcade"));
const VerifyEmail = lazy(() => import("./Pages/VerifyEmail"));
const AdminDashboard = lazy(() => import("./Pages/Dashboard/AdminDashboard"));
const DarkWebHub = lazy(() => import("./Pages/Dashboard/DarkWebHub"));

function RouteFallback() {
  return (
    <div className="flex-1 min-h-[200px] flex items-center justify-center bg-[#070a12] text-white/60 text-xs font-medium">
      <div className="flex items-center gap-2.5">
        <span className="w-4 h-4 rounded-full border-2 border-cyan-400/30 border-t-cyan-400 animate-spin" />
        <span>Loading view...</span>
      </div>
    </div>
  );
}

export default function App() {
  useEffect(() => {
    const cleanupPanic = setupPanicKeyListener();
    let cleanupNative = null;
    setupNativeMobileIntegration().then((cleanup) => {
      cleanupNative = cleanup;
    });
    return () => {
      cleanupPanic?.();
      cleanupNative?.();
    };
  }, []);

  return (
    <ErrorBoundary title="ChatTornado Application Error">
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* PUBLIC ROUTE */}
          <Route path="/" element={<Login />} />
          <Route path="/verify-email" element={<VerifyEmail />} />

          {/* PROTECTED DASHBOARD */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route path="home" element={<Home />} />
            <Route path="messages" element={<Messages />} />
            <Route path="darkweb" element={<DarkWebHub />} />
            <Route path="arcade" element={<Arcade />} />
            <Route path="insights" element={<Insights />} />
            <Route path="profile" element={<Profile />} />
            <Route path="settings" element={<Settings />} />
            <Route path="admin" element={<AdminDashboard />} />
            <Route path="dashboard/messages" element={<Navigate to="/messages" replace />} />
            <Route path="dashboard" element={<Navigate to="/messages" replace />} />
          </Route>
          <Route path="/dashboard/messages" element={<Navigate to="/messages" replace />} />
          <Route path="/dashboard/*" element={<Navigate to="/messages" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
