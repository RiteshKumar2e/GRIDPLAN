import { LogOut, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../store/auth'
import { useToast } from '../../store/toast'

/** Signed-in user and sign-out control for the dark sidebar / mobile drawer. */
export function UserMenu({ collapsed = false }: { collapsed?: boolean }) {
  const { user, logout } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  if (!user) return null
  const initials = user.full_name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('')
  const signOut = async () => {
    setBusy(true)
    // Leave the protected workspace first, so the route guard never bounces through /login.
    navigate('/', { replace: true })
    try {
      await logout()
      toast.success('Signed out')
    } catch {
      toast.error('Sign-out could not reach the server', 'You have been signed out in this browser.')
    }
  }
  return (
    <div>
    {user.is_admin && (
      <Link to="/admin" title="Admin console"
        className="mb-1 flex h-10 items-center gap-3 rounded-sm px-3 text-sm font-medium text-ivory/85 transition-colors hover:bg-ivory/7 hover:text-ivory">
        <ShieldCheck className="size-4 shrink-0" aria-hidden />
        <span className={`whitespace-nowrap transition-opacity ${collapsed ? 'opacity-0' : ''}`}>Admin console</span>
      </Link>
    )}
    <div className="flex items-center gap-2.5 rounded-sm px-2 py-1.5">
      <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ivory/12 text-xs font-semibold text-ivory">{initials}</span>
      <div className={`min-w-0 flex-1 transition-opacity ${collapsed ? 'pointer-events-none opacity-0' : ''}`}>
        <p className="truncate text-sm font-medium text-ivory">{user.full_name}</p>
        <p className="truncate text-xs text-ivory/60">{user.is_admin ? 'Super Administrator' : user.company}</p>
      </div>
      <button
        onClick={signOut}
        disabled={busy}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm text-ivory/70 hover:bg-ivory/10 hover:text-ivory disabled:opacity-50 lg:size-8"
        aria-label="Sign out"
        title="Sign out"
      >
        <LogOut className="size-4" aria-hidden />
      </button>
    </div>
    </div>
  )
}
