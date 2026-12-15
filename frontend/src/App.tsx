import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MochiThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLayout } from './components/layout/AppLayout';
import { LoadingState } from './components/common';

import { LandingPage } from './pages/LandingPage/LandingPage';
import { LoginPage, RegisterPage } from './pages/Auth/AuthPages';
import { DashboardPage } from './pages/Dashboard/DashboardPage';
import { TransactionsPage } from './pages/Transactions/TransactionsPage';
import { BudgetsPage } from './pages/Budgets/BudgetsPage';
import { SavingsPage } from './pages/Savings/SavingsPage';
import { ReportsPage } from './pages/Reports/ReportsPage';
import { WalletsPage } from './pages/Wallets/WalletsPage';
import { JournalPage } from './pages/Journal/JournalPage';
import { MochiAIPage } from './pages/MochiAI/MochiAIPage';
import { SettingsPage } from './pages/Settings/SettingsPage';
import { PricingPage } from './pages/Pricing/PricingPage';
import { GroupSplitPage } from './pages/GroupSplit/GroupSplitPage';
import { AdminPage } from './pages/Admin/AdminPage';
import { MochiStorePage } from './pages/MochiStore/MochiStorePage';
import { DebtsPage } from './pages/Debts/DebtsPage';
import { SupportPage } from './pages/Support/SupportPage';
import { PrivacyPolicyPage, TermsOfServicePage } from './pages/Legal/LegalPages';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div style={{ padding: 36, maxWidth: 960, margin: '40px auto' }}>
        <LoadingState cards={3} message="Đang xác thực tài khoản Mochi Money..." />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

const GuestOnlyRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
};

const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'ADMIN') return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
};

export const App: React.FC = () => (
  <MochiThemeProvider>
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsOfServicePage />} />
            <Route
              path="/login"
              element={
                <GuestOnlyRoute>
                  <LoginPage />
                </GuestOnlyRoute>
              }
            />
            <Route
              path="/register"
              element={
                <GuestOnlyRoute>
                  <RegisterPage />
                </GuestOnlyRoute>
              }
            />

            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/transactions" element={<TransactionsPage initialTab={0} />} />
              <Route path="/recurring" element={<TransactionsPage initialTab={1} />} />
              <Route path="/categories" element={<TransactionsPage initialTab={2} />} />
              <Route path="/budgets" element={<BudgetsPage />} />
              <Route path="/savings" element={<SavingsPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/wallets" element={<WalletsPage initialTab={0} />} />
              <Route path="/bank-sync" element={<WalletsPage initialTab={1} />} />
              <Route path="/group-split" element={<GroupSplitPage />} />
              <Route path="/debts" element={<DebtsPage />} />
              <Route path="/journal" element={<JournalPage />} />
              <Route path="/mochi-ai" element={<MochiAIPage />} />
              <Route path="/store" element={<MochiStorePage />} />
              <Route path="/pricing" element={<PricingPage />} />
              <Route path="/support" element={<SupportPage />} />
              <Route
                path="/admin"
                element={
                  <AdminRoute>
                    <AdminPage />
                  </AdminRoute>
                }
              />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  </MochiThemeProvider>
);

export default App;
