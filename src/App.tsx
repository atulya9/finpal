import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { HomePage } from '@/pages/HomePage'
import { SettingsPage } from '@/pages/SettingsPage'
import { IncomeTaxPage } from '@/pages/tools/IncomeTaxPage'
import { AdvanceTaxPage } from '@/pages/tools/AdvanceTaxPage'
import { CapitalGainsPage } from '@/pages/tools/CapitalGainsPage'
import { FirePage } from '@/pages/tools/FirePage'
import { HraPage } from '@/pages/tools/HraPage'
import { LoanEmiPage } from '@/pages/tools/LoanEmiPage'
import { StepUpSipPage } from '@/pages/tools/StepUpSipPage'
import { TakeHomePage } from '@/pages/tools/TakeHomePage'
import { ToolsIndexPage } from '@/pages/tools/ToolsIndexPage'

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
