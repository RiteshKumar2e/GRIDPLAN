import {
  CalendarSync,
  ChartGantt,
  ClipboardList,
  Drill,
  FileText,
  FlaskConical,
  LayoutGrid,
  Settings2,
  Sigma,
  Zap,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}
export interface NavGroup {
  label: string
  items: NavItem[]
}

export const NAV: NavGroup[] = [
  {
    label: 'Plan',
    items: [
      { to: '/overview', label: 'Overview', icon: LayoutGrid },
      { to: '/schedule', label: 'Production schedule', icon: ChartGantt },
    ],
  },
  {
    label: 'Optimize',
    items: [
      { to: '/workspace/optimization', label: 'Optimization', icon: Sigma },
      { to: '/rescheduling', label: 'Rescheduling', icon: CalendarSync },
      { to: '/scenarios', label: 'Scenario simulator', icon: FlaskConical },
    ],
  },
  {
    label: 'Plant data',
    items: [
      { to: '/orders', label: 'Production orders', icon: ClipboardList },
      { to: '/machines', label: 'Machines', icon: Drill },
      { to: '/tariffs', label: 'Energy tariffs', icon: Zap },
    ],
  },
  {
    label: 'Insight',
    items: [
      { to: '/reports', label: 'Reports', icon: FileText },
      { to: '/settings', label: 'Plant settings', icon: Settings2 },
    ],
  },
]
