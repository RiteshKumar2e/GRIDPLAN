import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { RequireAuth } from './components/auth/RequireAuth'
import { LoadingBlock } from './components/common/ui'
import { AppShell } from './components/layout/AppShell'
import { PublicLayout } from './components/layout/PublicChrome'
import { PortfolioPromotion } from './components/layout/PortfolioPromotion'
import { AuthProvider } from './store/auth'
import { ConsentProvider } from './store/consent'
import { PlantProvider } from './store/plant'
import { ToastProvider } from './store/toast'

// Route-level code splitting keeps the first load small.
const LandingPage = lazy(() => import('./pages/LandingPage'))
const PlatformPage = lazy(() => import('./pages/LandingPage').then((m) => ({ default: m.PlatformPage })))
const HowItWorksPage = lazy(() => import('./pages/LandingPage').then((m) => ({ default: m.HowItWorksPage })))
const OptimizationOverviewPage = lazy(() => import('./pages/LandingPage').then((m) => ({ default: m.OptimizationOverviewPage })))
const SolutionsPage = lazy(() => import('./pages/LandingPage').then((m) => ({ default: m.SolutionsPage })))
const LoginPage = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.LoginPage })))
const RegisterPage = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.RegisterPage })))
const ForgotPasswordPage = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.ForgotPasswordPage })))
const ResetPasswordPage = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.ResetPasswordPage })))
const AdminLoginPage = lazy(() => import('./pages/AdminPages').then((m) => ({ default: m.AdminLoginPage })))
const AdminProtected = lazy(() => import('./pages/AdminPages').then((m) => ({ default: m.AdminProtected })))
const AdminOverviewPage = lazy(() => import('./pages/AdminPages').then((m) => ({ default: m.AdminOverviewPage })))
const AdminUsersPage = lazy(() => import('./pages/AdminPages').then((m) => ({ default: m.AdminUsersPage })))
const AdminOrdersPage = lazy(() => import('./pages/AdminPages').then((m) => ({ default: m.AdminOrdersPage })))
const AdminMachinesPage = lazy(() => import('./pages/AdminPages').then((m) => ({ default: m.AdminMachinesPage })))
const AdminOptimizationPage = lazy(() => import('./pages/AdminPages').then((m) => ({ default: m.AdminOptimizationPage })))
const AdminActivityPage = lazy(() => import('./pages/AdminPages').then((m) => ({ default: m.AdminActivityPage })))
const AdminSettingsPage = lazy(() => import('./pages/AdminPages').then((m) => ({ default: m.AdminSettingsPage })))
const OverviewPage = lazy(() => import('./pages/OverviewPage'))
const OrdersPage = lazy(() => import('./pages/OrdersPage'))
const MachinesPage = lazy(() => import('./pages/MachinesPage'))
const TariffsPage = lazy(() => import('./pages/TariffsPage'))
const SchedulePage = lazy(() => import('./pages/SchedulePage'))
const OptimizationPage = lazy(() => import('./pages/OptimizationPage'))
const ReschedulingPage = lazy(() => import('./pages/ReschedulingPage'))
const ScenariosPage = lazy(() => import('./pages/ScenariosPage'))
const ReportsPage = lazy(() => import('./pages/ReportsPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const PrivacyPage = lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.PrivacyPage })))
const TermsPage = lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.TermsPage })))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))

const page = (el: ReactNode) => <Suspense fallback={<div className="panel p-6"><LoadingBlock rows={6} /></div>}>{el}</Suspense>
const bare = (el: ReactNode) => <Suspense fallback={<div className="min-h-dvh bg-ivory" />}>{el}</Suspense>
const publicPage = (el: ReactNode) => (
  <PublicLayout>
    <div className="mx-auto max-w-[1200px] px-5 py-12 sm:px-8 sm:py-16">{page(el)}</div>
  </PublicLayout>
)

/** The planning workspace: signed-in users only, with plant settings loaded once. */
function Workspace() {
  return (
    <RequireAuth>
      <PlantProvider>
        <AppShell />
      </PlantProvider>
    </RequireAuth>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <ConsentProvider>
          <AuthProvider>
            <>
              <PortfolioPromotion />
              <Routes>
                <Route index element={bare(<LandingPage />)} />
                <Route path="platform" element={bare(<PlatformPage />)} />
                <Route path="how-it-works" element={bare(<HowItWorksPage />)} />
                <Route path="optimization" element={bare(<OptimizationOverviewPage />)} />
                <Route path="solutions" element={bare(<SolutionsPage />)} />
                <Route path="login" element={bare(<LoginPage />)} />
                <Route path="register" element={bare(<RegisterPage />)} />
                <Route path="forgot-password" element={bare(<ForgotPasswordPage />)} />
                <Route path="reset-password" element={bare(<ResetPasswordPage />)} />
                <Route path="admin/login" element={bare(<AdminLoginPage />)} />
                <Route path="admin" element={page(<AdminProtected />)}>
                  <Route index element={page(<AdminOverviewPage />)} />
                  <Route path="users" element={page(<AdminUsersPage />)} />
                  <Route path="production-orders" element={page(<AdminOrdersPage />)} />
                  <Route path="machines" element={page(<AdminMachinesPage />)} />
                  <Route path="optimization" element={page(<AdminOptimizationPage />)} />
                  <Route path="activity" element={page(<AdminActivityPage />)} />
                  <Route path="settings" element={page(<AdminSettingsPage />)} />
                </Route>
                <Route path="privacy" element={publicPage(<PrivacyPage />)} />
                <Route path="terms" element={publicPage(<TermsPage />)} />
                <Route element={<Workspace />}>
                  <Route path="overview" element={page(<OverviewPage />)} />
                  <Route path="orders" element={page(<OrdersPage />)} />
                  <Route path="machines" element={page(<MachinesPage />)} />
                  <Route path="tariffs" element={page(<TariffsPage />)} />
                  <Route path="schedule" element={page(<SchedulePage />)} />
                  <Route path="workspace/optimization" element={page(<OptimizationPage />)} />
                  <Route path="rescheduling" element={page(<ReschedulingPage />)} />
                  <Route path="scenarios" element={page(<ScenariosPage />)} />
                  <Route path="reports" element={page(<ReportsPage />)} />
                  <Route path="settings" element={page(<SettingsPage />)} />
                </Route>
                <Route path="*" element={publicPage(<NotFoundPage />)} />
              </Routes>
            </>
          </AuthProvider>
        </ConsentProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
