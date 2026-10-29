import { useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Button } from './components/ui'
import DashboardPage from './modules/dashboard'
import CalculatorsPage from './modules/calculators'
import SpcPage from './modules/spc'
import DowntimePage from './modules/downtime'
import QualityPage from './modules/quality'
import ChangesPage from './modules/changes'

const NAV = [
  { path: '/', label: 'Dashboard', element: <DashboardPage /> },
  { path: '/calculators', label: 'Calculators', element: <CalculatorsPage /> },
  { path: '/spc', label: 'SPC & Capability', element: <SpcPage /> },
  { path: '/downtime', label: 'Downtime & OEE', element: <DowntimePage /> },
  { path: '/quality', label: 'PFMEA & Root Cause', element: <QualityPage /> },
  { path: '/changes', label: 'Changes & Handover', element: <ChangesPage /> },
] as const

export default function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="row">
            <span className="brand-mark" aria-hidden>
              EW
            </span>
            Engineering Workbench
          </span>
          <Button variant="ghost" className="menu-toggle" aria-expanded={menuOpen} aria-controls="main-nav" onClick={() => setMenuOpen((o) => !o)}>
            Menu
          </Button>
        </div>
        <nav id="main-nav" className={menuOpen ? 'nav open' : 'nav'} aria-label="Main">
          {NAV.map((n) => (
            <NavLink key={n.path} to={n.path} end={n.path === '/'} onClick={() => setMenuOpen(false)}>
              {n.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="main" key={location.pathname}>
        <Routes>
          {NAV.map((n) => (
            <Route key={n.path} path={n.path} element={n.element} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
