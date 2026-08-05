import { lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { HomePage } from '@/pages/HomePage'
import { ToolsIndexPage } from '@/pages/tools/ToolsIndexPage'

const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const IncomeTaxPage = lazy(() =>
  import('@/pages/tools/IncomeTaxPage').then((m) => ({ default: m.IncomeTaxPage })),
)
const TakeHomePage = lazy(() =>
  import('@/pages/tools/TakeHomePage').then((m) => ({ default: m.TakeHomePage })),
)
const HraPage = lazy(() =>
  import('@/pages/tools/HraPage').then((m) => ({ default: m.HraPage })),
)
const AdvanceTaxPage = lazy(() =>
  import('@/pages/tools/AdvanceTaxPage').then((m) => ({ default: m.AdvanceTaxPage })),
)
const CapitalGainsPage = lazy(() =>
  import('@/pages/tools/CapitalGainsPage').then((m) => ({ default: m.CapitalGainsPage })),
)
const FirePage = lazy(() =>
  import('@/pages/tools/FirePage').then((m) => ({ default: m.FirePage })),
)
const StepUpSipPage = lazy(() =>
  import('@/pages/tools/StepUpSipPage').then((m) => ({ default: m.StepUpSipPage })),
)
const LoanEmiPage = lazy(() =>
  import('@/pages/tools/LoanEmiPage').then((m) => ({ default: m.LoanEmiPage })),
)

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="tools" element={<ToolsIndexPage />} />
          <Route path="tools/income-tax" element={<IncomeTaxPage />} />
          <Route path="tools/take-home" element={<TakeHomePage />} />
          <Route path="tools/hra" element={<HraPage />} />
          <Route path="tools/advance-tax" element={<AdvanceTaxPage />} />
          <Route path="tools/capital-gains" element={<CapitalGainsPage />} />
          <Route path="tools/fire" element={<FirePage />} />
          <Route path="tools/step-up-sip" element={<StepUpSipPage />} />
          <Route path="tools/loan-emi" element={<LoanEmiPage />} />
          <Route path="settings" element={<SettingsPage />} />
          {/* Legacy path */}
          <Route path="calculator" element={<Navigate to="/tools/income-tax" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
