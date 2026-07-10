import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { HomePage } from '@/pages/HomePage'
import { SettingsPage } from '@/pages/SettingsPage'
import { ComingSoonToolPage } from '@/pages/tools/ComingSoonToolPage'
import { IncomeTaxPage } from '@/pages/tools/IncomeTaxPage'
import { ToolsIndexPage } from '@/pages/tools/ToolsIndexPage'
import { LogoOptionsPage } from '@/pages/LogoOptionsPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="tools" element={<ToolsIndexPage />} />
          <Route path="tools/income-tax" element={<IncomeTaxPage />} />
          <Route path="tools/:toolId" element={<ComingSoonToolPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="logo-options" element={<LogoOptionsPage />} />
          {/* Legacy path */}
          <Route path="calculator" element={<Navigate to="/tools/income-tax" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
