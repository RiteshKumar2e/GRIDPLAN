import axios, { AxiosError } from 'axios'
import type { ApiErrorBody } from '../types/api'

// Always same-origin '/api': in production a Vercel rewrite forwards it to the backend, in
// development the Vite proxy does (see vite.config.ts). That keeps the HttpOnly sign-in cookie
// first-party on both localhost:5173 and the Vercel domain. VITE_API_BASE_URL may override it in
// development only (for example http://127.0.0.1:8000/api with a local backend).
const localApiURL = import.meta.env.VITE_API_BASE_URL || '/api'
const baseURL = import.meta.env.PROD ? '/api' : localApiURL

export const API_BASE_URL = baseURL

// The session lives in an HttpOnly cookie set by the API, so requests carry credentials.
export const http = axios.create({ baseURL, timeout: 150_000, withCredentials: true })

/** Fired when the API answers 401 on a non-auth request: the session ended or was revoked. */
export const UNAUTHORIZED_EVENT = 'gridplan:unauthorized'

/** Normalised error raised for every failed API call. */
export class ApiError extends Error {
  status: number
  code: string
  details: unknown
  requestId: string | null

  constructor(message: string, status: number, code: string, details: unknown, requestId: string | null) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
    this.requestId = requestId
  }

  /** Field-level messages for 422 responses: { "deadline": "..." }. */
  get fieldErrors(): Record<string, string> {
    if (!Array.isArray(this.details)) return {}
    const out: Record<string, string> = {}
    for (const d of this.details as { field?: string; message?: string }[]) {
      if (d && typeof d === 'object' && d.field) out[d.field] = d.message ?? 'Invalid value'
    }
    return out
  }

  /** Human-readable list of details (validation errors, conflicts, rejected CSV rows ...). */
  get detailLines(): string[] {
    if (!this.details) return []
    if (typeof this.details === 'string') return [this.details]
    if (Array.isArray(this.details)) {
      return this.details.map((d) => {
        if (typeof d === 'string') return d
        if (d && typeof d === 'object') {
          const o = d as Record<string, unknown>
          if (o.message) return o.field ? `${o.field}: ${o.message}` : String(o.message)
        }
        return JSON.stringify(d)
      })
    }
    return []
  }
}

http.interceptors.response.use(
  (r) => r,
  (err: AxiosError<ApiErrorBody>) => {
    if (err.response) {
      const requestUrl = String(err.config?.url ?? '')
      if (err.response.status === 401 && !requestUrl.startsWith('/auth/') && !requestUrl.startsWith('/admin/auth/')) {
        window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
      }
      const body = err.response.data
      const e = body?.error
      return Promise.reject(
        new ApiError(
          e?.message || `Request failed (${err.response.status})`,
          err.response.status,
          e?.code || 'http_error',
          e?.details,
          e?.request_id ?? null,
        ),
      )
    }
    if (err.code === 'ECONNABORTED') {
      return Promise.reject(new ApiError('The server took too long to respond.', 0, 'timeout', null, null))
    }
    return Promise.reject(
      new ApiError(
        `Cannot reach the GRIDPLAN API at ${baseURL}. Check that the backend is running.`,
        0,
        'network_error',
        null,
        null,
      ),
    )
  },
)

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message
  if (e instanceof Error) return e.message
  return 'Something went wrong.'
}
