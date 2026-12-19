import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { LoadingBlock } from './components/common/ui'
import { AppShell } from './components/layout/AppShell'
import { ConsentProvider } from './store/consent'
import { PlantProvider } from './store/plant'
import { ToastProvider } from './store/toast'

// Route-level code splitting keeps the first load small.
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

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <ConsentProvider>
          <PlantProvider>
            <Routes>
              <Route element={<AppShell />}>
                <Route index element={page(<OverviewPage />)} />
                <Route path="orders" element={page(<OrdersPage />)} />
                <Route path="machines" element={page(<MachinesPage />)} />
                <Route path="tariffs" element={page(<TariffsPage />)} />
                <Route path="schedule" element={page(<SchedulePage />)} />
                <Route path="optimization" element={page(<OptimizationPage />)} />
                <Route path="rescheduling" element={page(<ReschedulingPage />)} />
                <Route path="scenarios" element={page(<ScenariosPage />)} />
                <Route path="reports" element={page(<ReportsPage />)} />
                <Route path="settings" element={page(<SettingsPage />)} />
                <Route path="privacy" element={page(<PrivacyPage />)} />
                <Route path="terms" element={page(<TermsPage />)} />
                <Route path="*" element={page(<NotFoundPage />)} />
              </Route>
            </Routes>
          </PlantProvider>
        </ConsentProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
