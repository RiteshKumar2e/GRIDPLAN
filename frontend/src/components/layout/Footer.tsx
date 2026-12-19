import { Link } from 'react-router-dom'
import { useConsent } from '../../store/consent'

export const SUPPORT_EMAIL = (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined)?.trim() || ''

export function Footer() {
  const { reset } = useConsent()
  return (
    <footer className="no-print border-t border-line px-4 py-5 text-xs text-ink-2 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-[1480px] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p>
          GRIDPLAN · HackDay 2.0 · IND03 Dynamically scheduled production based on peak-load grid pricing
        </p>
        <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link to="/privacy" className="hover:text-ink hover:underline">Privacy</Link>
          <Link to="/terms" className="hover:text-ink hover:underline">Terms</Link>
          <button onClick={reset} className="hover:text-ink hover:underline">Privacy preferences</button>
          <a href={`${(import.meta.env.VITE_API_BASE_URL as string || 'https://gridplan-backend.vercel.app/api').replace(/\/api\/?$/, '')}/api/docs`} target="_blank" rel="noreferrer" className="hover:text-ink hover:underline">
            API documentation
          </a>
          {SUPPORT_EMAIL && (
            <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-ink hover:underline">{SUPPORT_EMAIL}</a>
          )}
        </nav>
      </div>
    </footer>
  )
}
