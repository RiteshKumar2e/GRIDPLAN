import { useEffect, useState } from 'react'
import { api } from '../../services/api'
import type { Health } from '../../types/api'

/** Live API + Turso connectivity status (polled every 60 s). */
export function HealthIndicator({ collapsed = false }: { collapsed?: boolean }) {
  const [health, setHealth] = useState<Health | null>(null)
  const [down, setDown] = useState(false)

  useEffect(() => {
    let alive = true
    const check = async () => {
      try {
        const h = await api.health()
        if (alive) {
          setHealth(h)
          setDown(false)
        }
      } catch {
        if (alive) setDown(true)
      }
    }
    void check()
    const t = setInterval(check, 60_000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])

  const ok = !down && health?.database.status === 'ok' && health.database.schema === 'ready'
  const label = down
    ? 'API unreachable'
    : !health
      ? 'Checking connection…'
      : health.database.status !== 'ok'
        ? 'Database unreachable'
        : health.database.schema !== 'ready'
          ? 'Schema not initialised'
          : `Turso connected · ${Math.round(health.database.latency_ms ?? 0)} ms`

  return (
    <div className="flex h-9 items-center gap-3 px-3 text-xs text-ivory/70" title={label} role="status">
      <span className="relative flex size-4 shrink-0 items-center justify-center">
        <span className={`size-2 rounded-full ${ok ? 'bg-[#8fc3a5]' : health || down ? 'bg-[#e39a7f]' : 'bg-ivory/40'}`} />
      </span>
      <span className={`truncate transition-opacity ${collapsed ? 'opacity-0' : ''}`}>{label}</span>
    </div>
  )
}
