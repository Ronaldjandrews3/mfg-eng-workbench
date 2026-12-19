import { Suspense, lazy, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Button } from './components/ui'
import { ErrorBoundary } from './components/ErrorBoundary'
import { RaMark } from './identity/RaMark'
import DashboardPage from './modules/dashboard'

// Module pages load on demand so the first paint only ships the dashboard.
const CalculatorsPage = lazy(() => import('./modules/calculators'))
const SpcPage = lazy(() => import('./modules/spc'))
const DowntimePage = lazy(() => import('./modules/downtime'))
const QualityPage = lazy(() => import('./modules/quality'))
const ChangesPage = lazy(() => import('./modules/changes'))

const NAV = [
  { path: '/', label: 'Dashboard', module: undefined, element: <DashboardPage /> },
  { path: '/calculators', label: 'Calculators', module: 'calculators', element: <CalculatorsPage /> },
  { path: '/spc', label: 'SPC & Capability', module: 'spc', element: <SpcPage /> },
  { path: '/downtime', label: 'Downtime & OEE', module: 'downtime', element: <DowntimePage /> },
  { path: '/quality', label: 'PFMEA & Root Cause', module: 'quality', element: <QualityPage /> },
  { path: '/changes', label: 'Changes & Handover', module: 'changes', element: <ChangesPage /> },
] as const

export default function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()

  return (
    <div className="app">
      <header className="masthead">
        <div className="masthead-inner">
          <div className="brand">
            <RaMark />
            <span className="brand-name">Engineering Workbench</span>
            <Button variant="ghost" className="menu-toggle" aria-expanded={menuOpen} aria-controls="main-nav" onClick={() => setMenuOpen((o) => !o)}>
              Menu
              <svg viewBox="0 0 16 16" aria-hidden="true" width="16" height="16">
                <path d={menuOpen ? 'M3 3l10 10M3 13L13 3' : 'M1 5h14M1 11h14'} stroke="currentColor" strokeWidth="1.6" />
              </svg>
            </Button>
          </div>
          <nav id="main-nav" className={menuOpen ? 'nav open' : 'nav'} aria-label="Main">
            {NAV.map((n) => (
              <NavLink key={n.path} to={n.path} end={n.path === '/'} onClick={() => setMenuOpen(false)}>
                {n.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="main" key={location.pathname}>
        <Suspense fallback={<p className="muted">Loading…</p>}>
          <Routes>
            {NAV.map((n) => (
              <Route key={n.path} path={n.path} element={<ErrorBoundary module={n.module}>{n.element}</ErrorBoundary>} />
            ))}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  )
}
