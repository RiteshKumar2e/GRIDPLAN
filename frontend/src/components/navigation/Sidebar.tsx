import { gsap } from 'gsap'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { NavLink } from 'react-router-dom'
import { UserMenu } from './UserMenu'
import { reducedMotion } from '../../animations/motion'
import { Logo } from '../common/Logo'
import { NAV } from './nav'
import { HealthIndicator } from './HealthIndicator'

export const SIDEBAR_WIDE = 248
export const SIDEBAR_NARROW = 68

export function NavList({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-5">
      {NAV.map((group) => (
        <div key={group.label}>
          <p className={`mb-1.5 px-3 text-2xs font-semibold uppercase tracking-[0.14em] text-ivory/55 transition-opacity ${collapsed ? 'opacity-0' : ''}`}>
            {group.label}
          </p>
          <ul className="flex flex-col gap-0.5">
            {group.items.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={to === '/'}
                  onClick={onNavigate}
                  title={collapsed ? label : undefined}
                  className={({ isActive }) =>
                    `group relative flex h-11 items-center gap-3 rounded-sm px-3 text-sm transition-colors lg:h-9 ${
                      isActive ? 'bg-ivory/12 font-medium text-ivory' : 'text-ivory/75 hover:bg-ivory/7 hover:text-ivory'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className={`absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-[#D9B4BE] transition-opacity ${isActive ? 'opacity-100' : 'opacity-0'}`} aria-hidden />
                      <Icon className="size-4 shrink-0" aria-hidden />
                      <span className={`truncate transition-opacity duration-200 ${collapsed ? 'pointer-events-none opacity-0' : ''}`}>{label}</span>
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const ref = useRef<HTMLElement>(null)
  const first = useRef(true)

  useEffect(() => {
    const width = collapsed ? SIDEBAR_NARROW : SIDEBAR_WIDE
    if (first.current || reducedMotion()) {
      gsap.set(ref.current, { width })
      first.current = false
      return
    }
    gsap.to(ref.current, { width, duration: 0.32, ease: 'power3.inOut' })
  }, [collapsed])

  return (
    <aside
      ref={ref}
      className="no-print sticky top-0 hidden h-dvh shrink-0 flex-col overflow-hidden bg-primary-deep text-ivory lg:flex"
      style={{ width: collapsed ? SIDEBAR_NARROW : SIDEBAR_WIDE }}
    >
      <div className="flex h-16 items-center px-3.5">
        <Logo tone="dark" collapsed={collapsed} className="h-8 w-auto" />
      </div>
      <div className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-3">
        <NavList collapsed={collapsed} />
      </div>
      <div className="flex flex-col gap-1 border-t border-ivory/10 p-2.5">
        <UserMenu collapsed={collapsed} />
        <HealthIndicator collapsed={collapsed} />
        <button
          onClick={onToggle}
          className="flex h-9 items-center gap-3 rounded-sm px-3 text-sm text-ivory/70 transition-colors hover:bg-ivory/7 hover:text-ivory"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
        >
          {collapsed ? <PanelLeftOpen className="size-4 shrink-0" /> : <PanelLeftClose className="size-4 shrink-0" />}
          <span className={`whitespace-nowrap transition-opacity ${collapsed ? 'opacity-0' : ''}`}>Collapse</span>
        </button>
      </div>
    </aside>
  )
}
