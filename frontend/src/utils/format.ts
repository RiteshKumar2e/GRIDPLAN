// Formatting helpers. Backend datetimes are plant-local ISO strings without a zone;
// `new Date("2026-12-20T04:00:00")` parses such strings as local time, which is what we want.

export const PRIORITY_LABEL: Record<number, string> = { 1: 'Low', 2: 'Medium', 3: 'High', 4: 'Critical' }
export const PERIOD_LABEL = { peak: 'Peak', normal: 'Normal', offpeak: 'Off-peak' } as const

const nf = (min: number, max: number) =>
  new Intl.NumberFormat('en-IN', { minimumFractionDigits: min, maximumFractionDigits: max })
const n0 = nf(0, 0)
const n1 = nf(0, 1)
const n2 = nf(2, 2)

export function money(value: number | null | undefined, currency = 'INR', digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value)
  } catch {
    return `${currency} ${digits ? n2.format(value) : n0.format(value)}`
  }
}

export const num = (v: number | null | undefined, digits = 0) =>
  v === null || v === undefined ? '—' : digits === 0 ? n0.format(v) : digits === 1 ? n1.format(v) : n2.format(v)

export const pct = (v: number | null | undefined, digits = 1) =>
  v === null || v === undefined ? '—' : `${v.toFixed(digits)}%`

export const signed = (v: number, digits = 0) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${num(Math.abs(v), digits)}`

export const parse = (iso: string) => new Date(iso)

const dtf = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', opts)
const fDateTime = dtf({ weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
const fDate = dtf({ weekday: 'short', day: '2-digit', month: 'short' })
const fDateLong = dtf({ day: '2-digit', month: 'short', year: 'numeric' })
const fTime = dtf({ hour: '2-digit', minute: '2-digit', hour12: false })

export const dateTime = (iso: string | null | undefined) => (iso ? fDateTime.format(parse(iso)) : '—')
export const dateOnly = (iso: string | null | undefined) => (iso ? fDate.format(parse(iso)) : '—')
export const dateLong = (iso: string | null | undefined) => (iso ? fDateLong.format(parse(iso)) : '—')
export const timeOnly = (iso: string | null | undefined) => (iso ? fTime.format(parse(iso)) : '—')

export function span(startIso: string, endIso: string): string {
  const a = parse(startIso)
  const b = parse(endIso)
  const sameDay = a.toDateString() === new Date(b.getTime() - 1).toDateString()
  return sameDay ? `${fDateTime.format(a)}–${fTime.format(b)}` : `${fDateTime.format(a)} – ${fDateTime.format(b)}`
}

export function hours(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  return m ? `${h} h ${m} min` : `${h} h`
}

export function durationBetween(startIso: string, endIso: string): string {
  return hours((parse(endIso).getTime() - parse(startIso).getTime()) / 60000)
}

export function relativeTime(iso: string): string {
  const diff = (Date.now() - parse(iso).getTime()) / 1000
  const abs = Math.abs(diff)
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  if (abs < 60) return rtf.format(-Math.round(diff), 'second')
  if (abs < 3600) return rtf.format(-Math.round(diff / 60), 'minute')
  if (abs < 86400) return rtf.format(-Math.round(diff / 3600), 'hour')
  return rtf.format(-Math.round(diff / 86400), 'day')
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Date → "YYYY-MM-DDTHH:mm" for <input type="datetime-local"> and the API (plant-local). */
export function toLocalInput(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
export const isoToInput = (iso: string) => iso.slice(0, 16)
export const inputToIso = (v: string) => (v.length === 16 ? `${v}:00` : v)
export const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function addHours(d: Date, h: number): Date {
  return new Date(d.getTime() + h * 3600_000)
}

export function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8') {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
