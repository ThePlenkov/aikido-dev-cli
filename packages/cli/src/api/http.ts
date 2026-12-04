import { AikidoApiError } from './types.ts'

export interface HttpOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  query?: Record<string, string | number | boolean | undefined>
  body?: unknown
  headers?: Record<string, string>
  expectedStatuses?: number[]
}

export interface HttpClientOptions {
  baseUrl: string
  fetchImpl?: typeof fetch
  headers?: () => Promise<Record<string, string>>
}

function cleanMessage(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const withoutControl = Array.from(value)
    .filter((char) => {
      const code = char.charCodeAt(0)
      return code >= 32 && code !== 127
    })
    .join('')
  const cleaned = withoutControl.replace(/\s+/g, ' ').trim()
  return cleaned ? cleaned.slice(0, 180) : undefined
}

function errorKind(status: number): 'auth' | 'plan' | 'rate-limit' | 'not-found' | 'server' {
  if (status === 401 || status === 403) return 'auth'
  if (status === 402) return 'plan'
  if (status === 429) return 'rate-limit'
  if (status === 404) return 'not-found'
  return 'server'
}

export function createHttpClient(options: HttpClientOptions): {
  request<T = unknown>(path: string, init?: HttpOptions): Promise<T>
} {
  const fetchImpl = options.fetchImpl ?? fetch
  return {
    async request<T = unknown>(path: string, init: HttpOptions = {}): Promise<T> {
      const url = new URL(
        path.startsWith('http')
          ? path
          : `${options.baseUrl.replace(/\/$/, '')}/${path.replace(/^\//, '')}`,
      )
      for (const [key, value] of Object.entries(init.query ?? {})) {
        if (value !== undefined) url.searchParams.set(key, String(value))
      }
      const authHeaders = options.headers ? await options.headers() : {}
      let response: Response
      try {
        response = await fetchImpl(url.toString(), {
          method: init.method ?? 'GET',
          headers: {
            Accept: 'application/json',
            ...authHeaders,
            ...init.headers,
            ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
          },
          body: init.body === undefined ? undefined : JSON.stringify(init.body),
          signal: AbortSignal.timeout(20_000),
        })
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err)
        throw new AikidoApiError('network', `Aikido request failed: ${detail}`)
      }

      const expected = init.expectedStatuses ?? [200]
      const text = await response.text()
      if (!expected.includes(response.status)) {
        let message: string | undefined
        try {
          const body = JSON.parse(text) as Record<string, unknown>
          message =
            cleanMessage(body.reason_phrase) ??
            cleanMessage(body.message) ??
            cleanMessage(body.error)
        } catch {
          message = cleanMessage(text)
        }
        const retry = Number.parseInt(response.headers.get('Retry-After') ?? '', 10)
        const kind = errorKind(response.status)
        const prefix =
          kind === 'plan'
            ? 'This Aikido API capability is not available on the workspace plan'
            : kind === 'auth'
              ? 'Aikido authentication failed; re-import or log in again'
              : `Aikido API request failed with HTTP ${response.status}`
        throw new AikidoApiError(kind, `${prefix}${message ? `: ${message}` : ''}`, {
          status: response.status,
          retryAfterSeconds: Number.isFinite(retry) ? retry : undefined,
        })
      }
      if (response.status === 204 || text.length === 0) return undefined as T
      try {
        return JSON.parse(text) as T
      } catch {
        throw new AikidoApiError('invalid-response', 'Aikido API returned a non-JSON response', {
          status: response.status,
        })
      }
    },
  }
}
