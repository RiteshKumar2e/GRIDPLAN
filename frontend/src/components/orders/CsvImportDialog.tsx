import { FileUp } from 'lucide-react'
import { useRef, useState } from 'react'
import { api } from '../../services/api'
import { ApiError, errorMessage } from '../../services/http'
import { Overlay } from '../common/Overlay'
import { Button, Callout } from '../common/ui'

type Result = Awaited<ReturnType<typeof api.orders.importCsv>>

export function CsvImportDialog({ open, onClose, onImported }: { open: boolean; onClose: () => void; onImported: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState<string | null>(null)

  const close = () => {
    setFile(null)
    setResult(null)
    setError(null)
    onClose()
  }

  const upload = async () => {
    if (!file) return
    if (file.size > 2_000_000) {
      setError('The file is larger than 2 MB.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const r = await api.orders.importCsv(file)
      setResult(r)
      if (r.created || r.updated) onImported()
    } catch (e) {
      setError(e instanceof ApiError ? [e.message, ...e.detailLines].join(' ') : errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Overlay
      open={open}
      onClose={close}
      title="Import orders from CSV"
      description="Rows are matched on Order ID: existing orders are updated, new IDs are created."
      footer={result ? <Button variant="primary" onClick={close}>Done</Button> : (
        <>
          <Button variant="ghost" onClick={close}>Cancel</Button>
          <Button variant="primary" icon={FileUp} disabled={!file} loading={busy} onClick={upload}>Import</Button>
        </>
      )}
    >
      {!result ? (
        <div className="space-y-4">
          <p className="text-sm text-ink-2">
            Required columns: <code className="font-mono text-xs text-ink">code, product_name, quantity, processing_minutes, machine_type, release_time, deadline, power_kw</code>.
            Optional: <code className="font-mono text-xs text-ink">operation, required_machine_code, priority, status, predecessor_codes</code> (separated by ;), <code className="font-mono text-xs text-ink">notes</code>.
            Export the current orders to get a template.
          </p>
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-md border border-dashed border-line-strong bg-ivory/50 px-4 py-8 text-center hover:border-primary-2">
            <FileUp className="size-5 text-primary-2" aria-hidden />
            <span className="text-sm font-medium text-ink">{file ? file.name : 'Choose a CSV file'}</span>
            <span className="text-xs text-ink-2">UTF-8, up to 2 MB / 2000 rows</span>
            <input ref={input} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          {error && <Callout tone="error" title="Import failed">{error}</Callout>}
        </div>
      ) : (
        <div className="space-y-3">
          <Callout tone={result.errors.length ? 'warning' : 'success'} title="Import finished">
            {result.created} created · {result.updated} updated · {result.errors.length} rejected
          </Callout>
          {result.errors.length > 0 && (
            <div className="max-h-64 overflow-auto rounded-sm border border-line">
              <table className="data-table">
                <thead><tr><th>Line</th><th>Order</th><th>Problem</th></tr></thead>
                <tbody>
                  {result.errors.map((e, i) => (
                    <tr key={i}><td className="num">{e.line}</td><td>{e.code || '—'}</td><td className="text-error">{e.error}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Overlay>
  )
}
