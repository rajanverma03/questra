import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "./ThemeContext";
import { AuthProvider } from "./AuthContext";
import { ToastProvider } from "../components/ui/Toast";
import { ProtectedRoute } from "./ProtectedRoute";

import { LandingPage } from "../pages/public/LandingPage";
import { CompetitionsPage } from "../pages/public/CompetitionsPage";
import { CompetitionDetailPage } from "../pages/public/CompetitionDetailPage";
import { HowItWorksPage } from "../pages/public/HowItWorksPage";

import { SignInPage } from "../pages/auth/SignInPage";
import { SignUpPage } from "../pages/auth/SignUpPage";
import { VerifyEmailPage } from "../pages/auth/VerifyEmailPage";

import { DashboardOverviewPage } from "../pages/participant/DashboardOverviewPage";
import { MyRegistrationsPage } from "../pages/participant/MyRegistrationsPage";
import { TeamsPage } from "../pages/participant/TeamsPage";
import { SubmissionsPage } from "../pages/participant/SubmissionsPage";
import { ResultsFeedbackPage } from "../pages/participant/ResultsFeedbackPage";
import { AppealsPage } from "../pages/participant/AppealsPage";
import { PayoutsPage } from "../pages/participant/PayoutsPage";
import { NotificationsPage } from "../pages/participant/NotificationsPage";
import { SupportPage } from "../pages/participant/SupportPage";
import { ProfilePage } from "../pages/participant/ProfilePage";

import { CompanyConsolePage } from "../pages/company/CompanyConsolePage";
import { JudgePortalPage } from "../pages/judge/JudgePortalPage";
import { AdminConsolePage } from "../pages/admin/AdminConsolePage";

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/competitions" element={<CompetitionsPage />} />
              <Route path="/competitions/:competitionId" element={<CompetitionDetailPage />} />
              <Route path="/how-it-works" element={<HowItWorksPage />} />

              {/* Auth */}
              <Route path="/sign-in" element={<SignInPage />} />
              <Route path="/sign-up" element={<SignUpPage />} />
              <Route path="/verify-email" element={<VerifyEmailPage />} />

              {/* Participant Workspace */}
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <DashboardOverviewPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/registrations"
                element={
                  <ProtectedRoute>
                    <MyRegistrationsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/teams"
                element={
                  <ProtectedRoute>
                    <TeamsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/submissions"
                element={
                  <ProtectedRoute>
                    <SubmissionsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/results"
                element={
                  <ProtectedRoute>
                    <ResultsFeedbackPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/appeals"
                element={
                  <ProtectedRoute>
                    <AppealsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/payouts"
                element={
                  <ProtectedRoute>
                    <PayoutsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/notifications"
                element={
                  <ProtectedRoute>
                    <NotificationsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/support"
                element={
                  <ProtectedRoute>
                    <SupportPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/profile"
                element={
                  <ProtectedRoute>
                    <ProfilePage />
                  </ProtectedRoute>
                }
              />

              {/* Company, Judge, Admin */}
              <Route
                path="/company"
                element={
                  <ProtectedRoute>
                    <CompanyConsolePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/judge"
                element={
                  <ProtectedRoute>
                    <JudgePortalPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute requireAdmin>
                    <AdminConsolePage />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
