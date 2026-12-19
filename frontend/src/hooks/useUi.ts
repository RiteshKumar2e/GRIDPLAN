import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

const APP = 'GRIDPLAN'

/** Sets a descriptive <title> and meta description per page. */
export function usePageMeta(title: string, description?: string) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP}` : `${APP} · Energy-aware production scheduling`
    if (description) {
      const meta = document.querySelector('meta[name="description"]')
      meta?.setAttribute('content', description)
    }
  }, [title, description])
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mql = window.matchMedia(query)
    const handler = () => setMatches(mql.matches)
    handler()
    mql.addEventListener('change', handler)
    return () => mql.removeEventListener('change', handler)
  }, [query])
  return matches
}

export const usePrefersReducedMotion = () => useMediaQuery('(prefers-reduced-motion: reduce)')

export function useLocalStorage<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw === null ? initial : (JSON.parse(raw) as T)
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      /* storage unavailable (private mode) – keep in memory */
    }
  }, [key, value])
  return [value, setValue] as const
}

/** Re-renders every `ms` so "current time" indicators stay live. */
export function useNow(ms = 60_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

/**
 * Opens a page's "create" form when it is reached with `?new=1` (links from the Overview's
 * setup checklist), once the page is ready, then removes the parameter from the address.
 */
export function useOpenFromQuery(open: () => void, ready = true) {
  const [params, setParams] = useSearchParams()
  const wantsNew = params.get('new') === '1'
  useEffect(() => {
    if (!wantsNew || !ready) return
    open()
    const next = new URLSearchParams(params)
    next.delete('new')
    setParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsNew, ready])
}
