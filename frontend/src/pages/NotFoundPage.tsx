import { ArrowLeft, Compass } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { NAV } from '../components/navigation/nav'
import { usePageMeta } from '../hooks/useUi'

export default function NotFoundPage() {
  usePageMeta('Page not found', 'The page you were looking for does not exist in GRIDPLAN.')
  const { pathname } = useLocation()
  const links = NAV.flatMap((g) => g.items).slice(0, 6)
  return (
    <div className="mx-auto max-w-xl py-10 sm:py-16">
      <p className="num text-sm font-semibold text-primary-2">404</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink">This page is not on the plan</h1>
      <p className="mt-3 text-ink-2">
        Nothing is scheduled at <code className="break-all rounded-xs bg-cream px-1.5 py-0.5 text-sm text-ink">{pathname}</code>. The link may be
        outdated, or the address may have a typo.
      </p>
      <Link to="/" className="mt-6 inline-flex h-9 items-center gap-2 rounded-sm bg-primary px-3.5 text-sm font-medium text-ivory hover:bg-primary-deep">
        <ArrowLeft className="size-4" aria-hidden />Back to homepage
      </Link>
      <div className="mt-10 border-t border-line pt-6">
        <p className="eyebrow mb-3 flex items-center gap-1.5"><Compass className="size-3.5" aria-hidden />Where to next</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {links.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <Link to={to} className="flex items-center gap-2.5 rounded-sm border border-line bg-surface px-3 py-2.5 text-sm text-ink hover:border-line-strong hover:bg-ivory">
                <Icon className="size-4 text-primary-2" aria-hidden />{label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
