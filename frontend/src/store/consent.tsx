import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { useLocalStorage } from '../hooks/useUi'
import { analyticsConfigured, loadAnalytics } from '../services/analytics'

/**
 * Privacy consent. GRIDPLAN sets only a strictly necessary sign-in cookie. It keeps interface preferences in
 * localStorage (strictly necessary) and loads optional, cookie-less analytics
 * only when an analytics domain is configured AND the user opts in.
 */
type Choice = 'unset' | 'essential' | 'analytics'
interface ConsentCtx {
  choice: Choice
  analyticsAvailable: boolean
  setChoice: (c: Exclude<Choice, 'unset'>) => void
  reset: () => void
}

const Ctx = createContext<ConsentCtx | null>(null)

export function ConsentProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useLocalStorage<Choice>('gridplan.consent.v1', 'unset')
  useEffect(() => {
    if (choice === 'analytics' && analyticsConfigured) loadAnalytics()
  }, [choice])
  const value = useMemo<ConsentCtx>(
    () => ({ choice, analyticsAvailable: analyticsConfigured, setChoice, reset: () => setChoice('unset') }),
    [choice, setChoice],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useConsent(): ConsentCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useConsent must be used inside ConsentProvider')
  return ctx
}
