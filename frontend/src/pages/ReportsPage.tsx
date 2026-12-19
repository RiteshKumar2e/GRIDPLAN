import { Download, FileText, Printer } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Badge, Button, EmptyState, ErrorState, LoadingBlock, Panel } from '../components/common/ui'
import { PageHeader } from '../components/layout/PageHeader'
import { useAsync } from '../hooks/useAsync'
import { usePageMeta } from '../hooks/useUi'
import { api } from '../services/api'
import { errorMessage } from '../services/http'
import { usePlant } from '../store/plant'
import { useToast } from '../store/toast'
import { dateTime, downloadText, num, pct } from '../utils/format'

const TYPES = [
  { key: 'schedule', label: 'Production schedule', help: 'Every assignment in the active schedule with machine, times, energy and cost.' },
  { key: 'energy-cost', label: 'Energy cost', help: 'Electricity cost and energy by tariff period for the active schedule.' },
  { key: 'utilization', label: 'Machine utilization', help: 'Busy versus available hours per machine.' },
  { key: 'deadline-compliance', label: 'Deadline compliance', help: 'Planned finish against deadline for each order.' },
  { key: 'optimization', label: 'Optimization runs', help: 'Solver status, cost and saving for recent runs.' },
  { key: 'scenario-comparison', label: 'Scenario comparison', help: 'Saved what-if simulations and their deltas. Simulations only.' },
]

const humanize = (k: string) => k.replace(/_/g, ' ').replace(/\bpct\b/, '%').replace(/\bkwh\b/i, 'kWh').replace(/^./, (c) => c.toUpperCase())

export default function ReportsPage() {
  usePageMeta('Reports', 'Production, energy cost, utilization, deadline compliance, optimization and scenario reports with CSV export and print view.')
  const toast = useToast()
  const { fmtMoney } = usePlant()
  const [params, setParams] = useSearchParams()
  const type = TYPES.some((t) => t.key === params.get('type')) ? params.get('type')! : 'schedule'
  const meta = TYPES.find((t) => t.key === type)!
  const report = useAsync(() => api.reports.get(type), [type])
  const [downloading, setDownloading] = useState(false)

  const fmtSummary = (k: string, v: unknown) => {
    if (typeof v !== 'number') return String(v ?? '—')
    if (k.includes('cost') || k.includes('saving')) return fmtMoney(v)
    if (k.endsWith('pct')) return pct(v)
    if (k.includes('kwh')) return `${num(v)} kWh`
    return num(v, Number.isInteger(v) ? 0 : 1)
  }
  const fmtCell = (v: string | number | null) => (v === null || v === '' ? '—' : typeof v === 'number' ? num(v, Number.isInteger(v) ? 0 : 2) : v)

  const download = async () => {
    setDownloading(true)
    try {
      const csv = await api.reports.csv(type)
      downloadText(`gridplan-${type}-${new Date().toISOString().slice(0, 10)}.csv`, csv)
      toast.success('CSV downloaded')
    } catch (e) {
      toast.error('Could not export CSV', errorMessage(e))
    } finally {
      setDownloading(false)
    }
  }

  const r = report.data
  return (
    <div>
      <PageHeader
        eyebrow="Analyse"
        title="Reports"
        description="Tables built from live plant data. Download any report as CSV or print it."
        actions={
          <>
            <Button icon={Printer} onClick={() => window.print()} disabled={!r}>Print</Button>
            <Button variant="primary" icon={Download} onClick={download} loading={downloading} disabled={!r}>Download CSV</Button>
          </>
        }
      />

      <nav aria-label="Report type" className="no-print -mx-1 mb-5 flex gap-1 overflow-x-auto px-1 pb-1">
        {TYPES.map((t) => (
          <button key={t.key} onClick={() => setParams({ type: t.key })} aria-current={t.key === type ? 'page' : undefined}
            className={`min-h-11 shrink-0 rounded-sm border px-3 py-1.5 text-sm font-medium transition-colors md:min-h-0 ${t.key === type ? 'border-primary bg-primary text-ivory' : 'border-line-strong bg-surface text-ink-2 hover:bg-cream hover:text-ink'}`}>
            {t.label}
          </button>
        ))}
      </nav>

      {report.error ? (
        <ErrorState error={report.error} onRetry={report.reload} title="Could not build this report" />
      ) : !r ? (
        <Panel><LoadingBlock rows={8} /></Panel>
      ) : (
        <div className="space-y-5">
          <div className="hidden print:block">
            <p className="text-xs">GRIDPLAN · {r.title} · generated {dateTime(r.generated_at)}{r.is_demo_data ? ' · demo data' : ''}</p>
          </div>
          <Panel
            title={r.title}
            subtitle={`${meta.help} Generated ${dateTime(r.generated_at)}.`}
            actions={<div className="flex gap-1.5">
              {r.is_demo_data && <Badge tone="warning">Demo data</Badge>}
              {type === 'scenario-comparison' && <Badge tone="info">Simulated</Badge>}
            </div>}
          >
            {r.schedule && (
              <p className="mb-3 text-sm text-ink-2">
                Schedule v{r.schedule.version} · {r.schedule.name} · {dateTime(r.schedule.horizon_start)} – {dateTime(r.schedule.horizon_end)}
              </p>
            )}
            {Object.keys(r.summary).length > 0 && (
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {Object.entries(r.summary).map(([k, v]) => (
                  <div key={k} className={`rounded-sm border border-line bg-ivory px-3 py-2 ${k === 'note' ? 'col-span-full' : ''}`}>
                    <dt className="eyebrow">{humanize(k)}</dt>
                    <dd className={k === 'note' ? 'mt-0.5 text-sm text-ink-2' : 'num mt-0.5 text-lg font-semibold text-ink'}>{fmtSummary(k, v)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Panel>

          <Panel title={`${r.rows.length} row${r.rows.length === 1 ? '' : 's'}`} bodyClass="p-0">
            {r.rows.length ? (
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead><tr>{r.columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
                  <tbody>
                    {r.rows.map((row, i) => (
                      <tr key={i}>
                        {r.columns.map((c) => (
                          <td key={c.key} className={typeof row[c.key] === 'number' ? 'num text-right' : undefined}>{fmtCell(row[c.key])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState icon={FileText} title="Nothing to report yet">
                {type === 'scenario-comparison' ? 'Run a simulation in the scenario simulator first.'
                  : type === 'optimization' ? 'Run the optimizer to record a run.'
                  : 'There is no active schedule. Run the optimizer to create one.'}
              </EmptyState>
            )}
          </Panel>
        </div>
      )}
    </div>
  )
}
