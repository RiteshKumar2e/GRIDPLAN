import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api } from '../services/api'
import { ApiError, UNAUTHORIZED_EVENT } from '../services/http'
import type { RegisterInput, User } from '../types/api'

type Status = 'loading' | 'authenticated' | 'anonymous' | 'unreachable'

interface AuthCtx {
  user: User | null
  status: Status
  login: (email: string, password: string, remember: boolean) => Promise<User>
  register: (body: RegisterInput) => Promise<User>
  /** Open a temporary demo workspace (no sign-up). */
  tryDemo: () => Promise<User>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

const Ctx = createContext<AuthCtx | null>(null)

/**
 * Session state. The API keeps the session in an HttpOnly cookie, so the browser
 * never sees a token; this provider only asks the API who is signed in.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [status, setStatus] = useState<Status>('loading')

  const refresh = useCallback(async () => {
    try {
      const { user: current } = await api.auth.session()
      setUser(current)
      setStatus(current ? 'authenticated' : 'anonymous')
    } catch (e) {
      // Older backends have no /auth/session: fall back to /auth/me (401 = signed out).
      if (e instanceof ApiError && e.status === 404) {
        try {
          setUser(await api.auth.me())
          setStatus('authenticated')
        } catch (err) {
          setUser(null)
          setStatus(err instanceof ApiError && err.status === 401 ? 'anonymous' : 'unreachable')
        }
        return
      }
      setUser(null)
      setStatus('unreachable')
    }
  }, [])

  useEffect(() => {
    void refresh()
    const onUnauthorized = () => {
      setUser(null)
      setStatus('anonymous')
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [refresh])

  const login = useCallback(async (email: string, password: string, remember: boolean) => {
    const u = await api.auth.login({ email, password, remember })
    setUser(u)
    setStatus('authenticated')
    return u
  }, [])

  const register = useCallback(async (body: RegisterInput) => {
    const u = await api.auth.register(body)
    setUser(u)
    setStatus('authenticated')
    return u
  }, [])

  const tryDemo = useCallback(async () => {
    const u = await api.auth.demo()
    setUser(u)
    setStatus('authenticated')
    return u
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.auth.logout()
    } finally {
      setUser(null)
      setStatus('anonymous')
    }
  }, [])

  const value = useMemo(() => ({ user, status, login, register, tryDemo, logout, refresh }), [user, status, login, register, tryDemo, logout, refresh])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}

/** Only allow same-site relative paths as post-login destinations (no open redirects). */
export function safeNext(next: string | null | undefined, fallback = '/overview'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return fallback
  if (['/login', '/register', '/forgot-password', '/reset-password'].some((p) => next.startsWith(p))) return fallback
  return next
}
