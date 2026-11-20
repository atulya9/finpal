import { lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { HomePage } from '@/pages/HomePage'
import { ToolsIndexPage } from '@/pages/tools/ToolsIndexPage'
import { TOOL_META, TOOL_ORDER } from '@/tools/registry'
import { TOOL_PAGES } from '@/tools/routes'

const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const PrivacyPage = lazy(() =>
  import('@/pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
)
const ImportPage = lazy(() => import('@/pages/ImportPage').then((m) => ({ default: m.ImportPage })))
const MethodologyPage = lazy(() =>
  import('@/pages/MethodologyPage').then((m) => ({ default: m.MethodologyPage })),
)
const GuidesIndexPage = lazy(() =>
  import('@/pages/guides/GuidesIndexPage').then((m) => ({ default: m.GuidesIndexPage })),
)
const GuidePage = lazy(() =>
  import('@/pages/guides/GuidePage').then((m) => ({ default: m.GuidePage })),
)
const SalaryIndexPage = lazy(() =>
  import('@/pages/salary/SalaryIndexPage').then((m) => ({ default: m.SalaryIndexPage })),
)
const SalaryDetailPage = lazy(() =>
  import('@/pages/salary/SalaryDetailPage').then((m) => ({ default: m.SalaryDetailPage })),
)
const NotFoundPage = lazy(() =>
  import('@/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
)

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="tools" element={<ToolsIndexPage />} />
          {TOOL_ORDER.map((id) => {
            const Page = TOOL_PAGES[id]
            const path = TOOL_META[id].path.replace(/^\//, '')
            return <Route key={id} path={path} element={<Page />} />
          })}
          <Route path="settings" element={<SettingsPage />} />
          <Route path="privacy" element={<PrivacyPage />} />
          <Route path="methodology" element={<MethodologyPage />} />
          <Route path="guides" element={<GuidesIndexPage />} />
          <Route path="guides/:slug" element={<GuidePage />} />
          <Route path="salary" element={<SalaryIndexPage />} />
          <Route path="salary/:slug" element={<SalaryDetailPage />} />
          <Route path="import" element={<ImportPage />} />
          {/* Legacy path — production uses public/_redirects 301 */}
          <Route path="calculator" element={<Navigate to="/tools/income-tax" replace />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
