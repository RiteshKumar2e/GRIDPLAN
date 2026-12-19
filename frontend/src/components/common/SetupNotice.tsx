import { Database } from 'lucide-react'
import { ApiError, errorMessage } from '../../services/http'
import { Panel } from './ui'

/** Shown when the backend is unreachable or the Turso database has not been initialised/seeded. */
export function SetupNotice({ error }: { error: unknown }) {
  const notSeeded = error instanceof ApiError && (error.status === 404 || error.code === 'settings_missing')
  return (
    <Panel>
      <div className="mx-auto max-w-2xl py-8">
        <div className="mb-4 flex size-11 items-center justify-center rounded-md border border-line bg-ivory">
          <Database className="size-5 text-primary-2" aria-hidden />
        </div>
        <h1 className="text-xl font-semibold text-ink">{notSeeded ? 'The plant database is empty' : 'GRIDPLAN cannot reach its backend'}</h1>
        <p className="mt-1 text-sm text-ink-2">{errorMessage(error)}</p>
        <p className="mt-4 text-sm text-ink">
          {notSeeded ? 'Initialise the Turso schema and load the demonstration dataset:' : 'Start the API (it reads Turso credentials from backend/.env):'}
        </p>
        <pre className="mt-2 overflow-x-auto rounded-sm border border-line bg-ivory p-3 font-mono text-xs text-ink">
{notSeeded
  ? `cd backend\npython -m scripts.init_db\npython -m scripts.seed`
  : `cd backend\n.venv\\Scripts\\activate        # source .venv/bin/activate on macOS/Linux\nuvicorn app.main:app --reload --port 8000`}
        </pre>
      </div>
    </Panel>
  )
}
