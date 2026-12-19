import { X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { overlayIn, overlayOut } from '../../animations/motion'
import { Button } from './ui'

interface OverlayProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
  /** modal = centred dialog, drawer = right-side panel */
  kind?: 'modal' | 'drawer'
}

const WIDTH = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }

/** Accessible modal / drawer with focus trapping, Escape to close and GSAP transitions. */
export function Overlay({ open, onClose, title, description, children, footer, size = 'md', kind = 'modal' }: OverlayProps) {
  const [mounted, setMounted] = useState(open)
  const backdrop = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const lastFocus = useRef<HTMLElement | null>(null)
  const from = kind === 'drawer' ? 'right' : 'center'

  useEffect(() => {
    if (open) setMounted(true)
    else if (mounted) overlayOut(backdrop.current, panel.current, from, () => setMounted(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useLayoutEffect(() => {
    if (!mounted || !open) return
    lastFocus.current = document.activeElement as HTMLElement
    overlayIn(backdrop.current, panel.current, from)
    const first = panel.current?.querySelector<HTMLElement>('[data-autofocus], input, select, textarea, button:not([data-close])')
    ;(first ?? panel.current)?.focus()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
      lastFocus.current?.focus?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, open])

  const onKey = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
    }
    if (e.key !== 'Tab' || !panel.current) return
    const f = panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')
    if (!f.length) return
    const first = f[0]
    const last = f[f.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }, [onClose])

  if (!mounted) return null
  const isDrawer = kind === 'drawer'
  return createPortal(
    <div className="fixed inset-0 z-[60]" onKeyDown={onKey}>
      <div ref={backdrop} className="absolute inset-0 bg-[#282321]/45" onClick={onClose} aria-hidden />
      <div className={isDrawer ? 'absolute inset-y-0 right-0 flex w-full justify-end' : 'absolute inset-0 flex items-end justify-center p-0 sm:items-center sm:p-6'}>
        <div
          ref={panel}
          role="dialog"
          aria-modal="true"
          aria-label={typeof title === 'string' ? title : undefined}
          tabIndex={-1}
          className={`relative flex max-h-full w-full flex-col bg-surface shadow-[var(--shadow-overlay)] outline-none ${
            isDrawer ? `h-full ${WIDTH[size]} border-l border-line` : `${WIDTH[size]} max-h-[92vh] rounded-t-md border border-line sm:rounded-md`
          }`}
        >
          <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-ink">{title}</h2>
              {description && <p className="mt-0.5 text-sm text-ink-2">{description}</p>}
            </div>
            <button data-close onClick={onClose} className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm text-ink-3 hover:bg-cream hover:text-ink sm:size-9" aria-label="Close">
              <X className="size-4" />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-ivory/50 px-5 py-3">{footer}</footer>}
        </div>
      </div>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({ open, onClose, onConfirm, title, children, confirmLabel = 'Confirm', danger, loading }: {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  children: ReactNode
  confirmLabel?: string
  danger?: boolean
  loading?: boolean
}) {
  return (
    <Overlay
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading} data-autofocus>{confirmLabel}</Button>
        </>
      }
    >
      <div className="text-sm text-ink-2">{children}</div>
    </Overlay>
  )
}
