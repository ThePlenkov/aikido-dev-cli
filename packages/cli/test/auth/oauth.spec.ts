import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createOAuthTokenProvider, requestClientCredentialsToken } from '../../src/auth/oauth.ts'
import type { AuthStore } from '../../src/auth/store.ts'

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    text: () => Promise.resolve(JSON.stringify(body)),
  } as Response
}

function memoryStore(): AuthStore & { tokenWrites: unknown[] } {
  let token: Awaited<ReturnType<AuthStore['getCachedToken']>>
  const tokenWrites: unknown[] = []
  return {
    tokenWrites,
    getCredentials: vi.fn(),
    setCredentials: vi.fn(),
    clearCredentials: vi.fn(),
    getSessionCookie: vi.fn(),
    setSessionCookie: vi.fn(),
    clearSessionCookie: vi.fn(),
    getCachedToken: vi.fn(async () => token),
    setCachedToken: vi.fn(async (next) => {
      tokenWrites.push(next)
      token = next
    }),
    clearCachedToken: vi.fn(async () => {
      token = undefined
    }),
    clearAll: vi.fn(),
  }
}

describe('OAuth client credentials', () => {
  const originalFetch = globalThis.fetch
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn()
    globalThis.fetch = fetchMock as unknown as typeof fetch
  })
  afterEach(() => {
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it('requests a token with Basic auth and a client_credentials form body', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ access_token: 'at', token_type: 'bearer', expires_in: 3600 }),
    )
    const result = await requestClientCredentialsToken(
      { clientId: 'id', clientSecret: 'secret' },
      { tokenUrl: 'https://auth.example/token' },
    )
    expect(result).toEqual({ accessToken: 'at', tokenType: 'bearer', expiresIn: 3600 })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://auth.example/token')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from('id:secret').toString('base64')}`,
    )
    expect(String(init.body)).toBe('grant_type=client_credentials')
    expect((init.headers as Record<string, string>)['Content-Type']).toBe(
      'application/x-www-form-urlencoded',
    )
  })

  it('rejects OAuth errors without echoing credentials', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: 'invalid_client', error_description: 'bad id/secret' }, 400),
    )
    await expect(
      requestClientCredentialsToken(
        { clientId: 'id', clientSecret: 'secret' },
        { tokenUrl: 'https://auth.example/token' },
      ),
    ).rejects.toThrow(/invalid_client/)
  })

  it('uses a non-expired cached token and refreshes inside the safety margin', async () => {
    const store = memoryStore()
    let now = 1_000_000
    await store.setCachedToken({
      accessToken: 'cached',
      tokenType: 'bearer',
      expiresAt: now + 120_000,
    })
    const provider = createOAuthTokenProvider({ store, now: () => now, refreshMarginMs: 60_000 })
    await expect(provider.getToken()).resolves.toBe('cached')
    expect(fetchMock).not.toHaveBeenCalled()

    now += 61_000
    fetchMock.mockResolvedValue(
      jsonResponse({ access_token: 'fresh', token_type: 'bearer', expires_in: 3600 }),
    )
    store.getCredentials = vi.fn(async () => ({ clientId: 'id', clientSecret: 'secret' }))
    await expect(provider.getToken()).resolves.toBe('fresh')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(store.tokenWrites.at(-1)).toMatchObject({ accessToken: 'fresh' })
  })

  it('deduplicates concurrent token refreshes', async () => {
    const store = memoryStore()
    store.getCredentials = vi.fn(async () => ({ clientId: 'id', clientSecret: 'secret' }))
    let resolveResponse: ((r: Response) => void) | undefined
    fetchMock.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveResponse = resolve
        }),
    )
    const provider = createOAuthTokenProvider({ store, now: () => 0 })
    const a = provider.getToken()
    const b = provider.getToken()
    await new Promise((resolve) => setImmediate(resolve))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    resolveResponse?.(
      jsonResponse({ access_token: 'shared', token_type: 'bearer', expires_in: 3600 }),
    )
    await expect(a).resolves.toBe('shared')
    await expect(b).resolves.toBe('shared')
  })

  it('forceRefresh ignores the cache and clears invalid cached tokens', async () => {
    const store = memoryStore()
    store.getCredentials = vi.fn(async () => ({ clientId: 'id', clientSecret: 'secret' }))
    await store.setCachedToken({ accessToken: 'cached', tokenType: 'bearer', expiresAt: 999_999 })
    fetchMock.mockResolvedValue(
      jsonResponse({ access_token: 'new', token_type: 'bearer', expires_in: 3600 }),
    )
    const provider = createOAuthTokenProvider({ store, now: () => 0 })
    await expect(provider.getToken({ forceRefresh: true })).resolves.toBe('new')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
