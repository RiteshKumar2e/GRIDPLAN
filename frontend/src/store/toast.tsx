import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { gsap } from 'gsap'
import { reducedMotion } from '../animations/motion'
import { errorMessage, ApiError } from '../services/http'

type Tone = 'success' | 'error' | 'info'
interface Toast {
  id: number
  tone: Tone
  title: string
  body?: string
  lines?: string[]
}
interface ToastApi {
  success: (title: string, body?: string) => void
  info: (title: string, body?: string) => void
  error: (title: string, err?: unknown) => void
}

const Ctx = createContext<ToastApi | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const seq = useRef(0)
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = ++seq.current
    setToasts((all) => [...all.slice(-3), { ...t, id }])
    setTimeout(() => dismiss(id), t.tone === 'error' ? 9000 : 5000)
  }, [dismiss])

  const api = useMemo<ToastApi>(() => ({
    success: (title, body) => push({ tone: 'success', title, body }),
    info: (title, body) => push({ tone: 'info', title, body }),
    error: (title, err) =>
      push({
        tone: 'error',
        title,
        body: err ? errorMessage(err) : undefined,
        lines: err instanceof ApiError ? err.detailLines.slice(0, 4) : undefined,
      }),
  }), [push])

  return (
    <Ctx.Provider value={api}>
      {children}
      <div
        className="no-print pointer-events-none fixed inset-x-3 bottom-3 z-[70] flex flex-col items-end gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5"
        aria-live="polite"
        role="status"
      >
        {toasts.map((t) => <ToastItem key={t.id} toast={t} onClose={() => dismiss(t.id)} />)}
      </div>
    </Ctx.Provider>
  )
}

const TONE = {
  success: { icon: CheckCircle2, bar: 'bg-success', ink: 'text-success' },
  error: { icon: CircleAlert, bar: 'bg-error', ink: 'text-error' },
  info: { icon: Info, bar: 'bg-primary-2', ink: 'text-primary-2' },
}

function ToastItem({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (ref.current && !reducedMotion()) gsap.fromTo(ref.current, { y: 16, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.3, ease: 'power3.out' })
  }, [])
  const tone = TONE[toast.tone]
  const Icon = tone.icon
  return (
    <div
      ref={ref}
      role={toast.tone === 'error' ? 'alert' : undefined}
      className="pointer-events-auto relative flex w-full max-w-sm overflow-hidden rounded-md border border-line bg-surface shadow-[var(--shadow-overlay)]"
    >
      <span className={`w-1 shrink-0 ${tone.bar}`} />
      <div className="flex flex-1 gap-3 px-3.5 py-3">
        <Icon className={`mt-0.5 size-4 shrink-0 ${tone.ink}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">{toast.title}</p>
          {toast.body && <p className="mt-0.5 text-sm text-ink-2">{toast.body}</p>}
          {toast.lines && toast.lines.length > 0 && (
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-ink-2">
              {toast.lines.map((l, i) => <li key={i}>{l}</li>)}
            </ul>
          )}
        </div>
        <button onClick={onClose} className="-mr-1 -mt-0.5 self-start rounded-sm p-1 text-ink-3 hover:bg-cream hover:text-ink" aria-label="Dismiss notification">
          <X className="size-3.5" />
        </button>
      </div>
    </div>
  )
}

export function useToast(): ToastApi {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}
