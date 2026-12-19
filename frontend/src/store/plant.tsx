import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api } from '../services/api'
import type { PlantSettings } from '../types/api'
import { money } from '../utils/format'

interface PlantCtx {
  settings: PlantSettings | null
  loading: boolean
  error: unknown
  currency: string
  fmtMoney: (v: number | null | undefined, digits?: number) => string
  refresh: () => Promise<void>
}

const Ctx = createContext<PlantCtx | null>(null)

/** Plant settings (planning horizon, currency, demo flag) shared by every page. */
export function PlantProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<PlantSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)

  const refresh = useCallback(async () => {
    try {
      setSettings(await api.settings.get())
      setError(null)
    } catch (e) {
      setError(e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const value = useMemo<PlantCtx>(() => {
    const currency = settings?.currency ?? 'INR'
    return { settings, loading, error, currency, refresh, fmtMoney: (v, d = 0) => money(v, currency, d) }
  }, [settings, loading, error, refresh])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function usePlant(): PlantCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('usePlant must be used inside PlantProvider')
  return ctx
}
