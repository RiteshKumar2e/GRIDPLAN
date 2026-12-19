import { RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../store/auth'
import { Logo } from '../common/Logo'

/** Renders children only for a signed-in user; otherwise sends the visitor to /login?next=… */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status, refresh } = useAuth()
  const { pathname, search } = useLocation()
  if (status === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-ivory" role="status" aria-live="polite">
        <div className="flex flex-col items-center gap-4">
          <Logo className="h-8 w-auto" interactive={false} />
          <p className="text-sm text-ink-2">Checking your session…</p>
        </div>
      </div>
    )
  }
  if (status === 'unreachable') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-ivory px-6">
        <div role="alert" className="max-w-md text-center">
          <Logo className="mx-auto h-8 w-auto" to="/" label="GRIDPLAN home" />
          <h1 className="mt-6 text-xl font-semibold text-ink">The GRIDPLAN API is not reachable</h1>
          <p className="mt-2 text-sm text-ink-2">Your session could not be checked. Make sure the backend is running, then try again.</p>
          <button onClick={() => void refresh()} className="mt-5 inline-flex h-10 items-center gap-2 rounded-[4px] bg-primary px-4 text-sm font-medium text-ivory hover:bg-primary-deep">
            <RefreshCw className="size-4" aria-hidden />Try again
          </button>
        </div>
      </div>
    )
  }
  if (status === 'anonymous') {
    return <Navigate to={`/login?next=${encodeURIComponent(pathname + search)}`} replace />
  }
  return <>{children}</>
}
