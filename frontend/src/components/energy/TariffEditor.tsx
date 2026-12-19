import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Period, TariffRate } from '../../types/api'
import { PERIOD_LABEL } from '../../utils/format'
import { Legend, PERIOD_COLOR, periodLegend } from './charts'
import { Button, Segmented } from '../common/ui'

const PERIODS: Period[] = ['offpeak', 'normal', 'peak']

/**
 * Interactive 24-hour tariff editor.
 * - Drag a bar vertically to change its price (0.05 steps).
 * - Click to select an hour, Shift+click to select a range, then set period/price for the selection.
 * - Arrow keys move the selection; +/- change the price of the selected hours.
 */
export function TariffEditor({ rates, onChange, currency }: { rates: TariffRate[]; onChange: (r: TariffRate[]) => void; currency: string }) {
  const [sel, setSel] = useState<number[]>([])
  const [anchor, setAnchor] = useState<number | null>(null)
  const [priceInput, setPriceInput] = useState('')
  const area = useRef<HTMLDivElement>(null)
  const drag = useRef<{ hour: number; startY: number; startPrice: number; moved: boolean } | null>(null)

  const max = useMemo(() => Math.max(5, ...rates.map((r) => r.price_per_kwh)) * 1.2, [rates])
  const sorted = useMemo(() => [...rates].sort((a, b) => a.hour - b.hour), [rates])

  useEffect(() => {
    if (sel.length === 1) setPriceInput(sorted[sel[0]]?.price_per_kwh.toFixed(2) ?? '')
  }, [sel, sorted])

  const update = useCallback((hours: number[], patch: Partial<TariffRate>) => {
    onChange(sorted.map((r) => (hours.includes(r.hour) ? { ...r, ...patch } : r)))
  }, [onChange, sorted])

  const select = (hour: number, extend: boolean) => {
    if (extend && anchor !== null) {
      const [a, b] = anchor <= hour ? [anchor, hour] : [hour, anchor]
      setSel(Array.from({ length: b - a + 1 }, (_, i) => a + i))
    } else {
      setSel([hour])
      setAnchor(hour)
    }
  }

  const onPointerDown = (e: React.PointerEvent, hour: number) => {
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    drag.current = { hour, startY: e.clientY, startPrice: sorted[hour].price_per_kwh, moved: false }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || !area.current) return
    const dy = d.startY - e.clientY
    if (Math.abs(dy) < 3 && !d.moved) return
    d.moved = true
    const h = area.current.clientHeight
    const price = Math.max(0, Math.round((d.startPrice + (dy / h) * max) * 20) / 20)
    update([d.hour], { price_per_kwh: price })
  }
  const onPointerUp = (e: React.PointerEvent, hour: number) => {
    const d = drag.current
    drag.current = null
    if (d && !d.moved) select(hour, e.shiftKey)
    else if (d) {
      setSel([hour])
      setAnchor(hour)
    }
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (!sel.length) return
    const last = sel[sel.length - 1]
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      const next = Math.min(23, Math.max(0, last + (e.key === 'ArrowRight' ? 1 : -1)))
      select(next, e.shiftKey)
    } else if (e.key === '+' || e.key === '=' || e.key === '-') {
      e.preventDefault()
      const delta = e.key === '-' ? -0.1 : 0.1
      onChange(sorted.map((r) => (sel.includes(r.hour) ? { ...r, price_per_kwh: Math.max(0, Math.round((r.price_per_kwh + delta) * 100) / 100) } : r)))
    }
  }

  const applyPrice = () => {
    const v = Number(priceInput)
    if (Number.isFinite(v) && v >= 0) update(sel, { price_per_kwh: Math.round(v * 100) / 100 })
  }

  const selPeriods = new Set(sel.map((h) => sorted[h]?.period))
  const selPeriod = selPeriods.size === 1 ? [...selPeriods][0] : undefined

  return (
    <div className="space-y-3">
      <div
        className="relative select-none rounded-sm border border-line bg-ivory/40 px-2 pt-3 pb-1 focus-visible:outline-2"
        tabIndex={0}
        role="group"
        aria-label="Hourly tariff editor. Click a bar to select an hour, Shift+click for a range, drag vertically to change the price, arrow keys to move, plus and minus to adjust."
        onKeyDown={onKey}
      >
        <div ref={area} className="flex h-48 items-end gap-[3px]" onPointerMove={onPointerMove}>
          {sorted.map((r) => {
            const selected = sel.includes(r.hour)
            return (
              <div key={r.hour} className="group relative flex h-full flex-1 flex-col justify-end">
                <span className={`num pointer-events-none mb-0.5 text-center text-[9px] leading-none text-ink-2 ${selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                  {r.price_per_kwh.toFixed(2)}
                </span>
                <div
                  onPointerDown={(e) => onPointerDown(e, r.hour)}
                  onPointerUp={(e) => onPointerUp(e, r.hour)}
                  className={`w-full cursor-ns-resize rounded-t-[3px] transition-[filter] hover:brightness-110 ${selected ? 'ring-2 ring-ink ring-offset-1 ring-offset-ivory' : ''}`}
                  style={{ height: `${Math.max(2, (r.price_per_kwh / max) * 100)}%`, background: PERIOD_COLOR[r.period], touchAction: 'none' }}
                  title={`${String(r.hour).padStart(2, '0')}:00 · ${PERIOD_LABEL[r.period]} · ${r.price_per_kwh.toFixed(2)} ${currency}/kWh`}
                />
              </div>
            )
          })}
        </div>
        <div className="mt-1 flex gap-[3px]" aria-hidden>
          {sorted.map((r) => (
            <span key={r.hour} className="num flex-1 text-center text-[9px] text-ink-2">{r.hour % 3 === 0 ? String(r.hour).padStart(2, '0') : ''}</span>
          ))}
        </div>
      </div>
      <Legend items={periodLegend} />

      <div className="flex flex-col gap-3 rounded-sm border border-line bg-surface p-3 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="min-w-32">
          <p className="eyebrow mb-1">Selection</p>
          <p className="num text-sm font-medium text-ink">
            {sel.length === 0 ? 'Click a bar' : sel.length === 1 ? `${String(sel[0]).padStart(2, '0')}:00–${String((sel[0] + 1) % 24).padStart(2, '0')}:00`
              : `${String(sel[0]).padStart(2, '0')}:00–${String((sel[sel.length - 1] + 1) % 24).padStart(2, '0')}:00 (${sel.length} h)`}
          </p>
        </div>
        <div>
          <p className="eyebrow mb-1">Period</p>
          {sel.length ? (
            <Segmented size="sm" label="Tariff period for selected hours" value={(selPeriod ?? '') as Period}
              onChange={(p) => update(sel, { period: p })} options={PERIODS.map((p) => ({ value: p, label: PERIOD_LABEL[p] }))} />
          ) : <p className="text-sm text-ink-2">—</p>}
        </div>
        <div className="flex items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="eyebrow">Price ({currency}/kWh)</span>
            <input type="number" min={0} step={0.05} value={priceInput} disabled={!sel.length} onChange={(e) => setPriceInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), applyPrice())} className="field-input w-28" />
          </label>
          <Button size="sm" disabled={!sel.length} onClick={applyPrice}>Apply</Button>
        </div>
        <Button size="sm" variant="ghost" className="sm:ml-auto" onClick={() => { setSel(Array.from({ length: 24 }, (_, i) => i)); setAnchor(0) }}>Select all hours</Button>
      </div>
    </div>
  )
}
