import { describe, expect, it, vi } from 'vitest'
import { resolveAuthProvider } from '../../src/auth/provider.ts'
import type { AuthStore } from '../../src/auth/store.ts'

function storeWith(input: { credentials?: boolean; cookie?: boolean }): AuthStore {
  return {
    getCredentials: vi.fn(async () =>
      input.credentials ? { clientId: 'id', clientSecret: 'secret' } : undefined,
    ),
    setCredentials: vi.fn(),
    clearCredentials: vi.fn(),
    getSessionCookie: vi.fn(async () => (input.cookie ? 'auth=cookie' : undefined)),
    setSessionCookie: vi.fn(),
    clearSessionCookie: vi.fn(),
    getCachedToken: vi.fn(),
    setCachedToken: vi.fn(),
    clearCachedToken: vi.fn(),
    clearAll: vi.fn(),
  }
}

describe('resolveAuthProvider', () => {
  it('prefers public-api when both providers are configured', async () => {
    const auth = await resolveAuthProvider({
      store: storeWith({ credentials: true, cookie: true }),
    })
    expect(auth.provider).toBe('public-api')
  })

  it('falls back to session when only the browser cookie exists', async () => {
    const auth = await resolveAuthProvider({ store: storeWith({ cookie: true }) })
    expect(auth).toMatchObject({ provider: 'session', sessionCookie: 'auth=cookie' })
  })

  it('honors an explicit provider selection and fails when it is not configured', async () => {
    await expect(
      resolveAuthProvider({ store: storeWith({ cookie: true }), provider: 'public-api' }),
    ).rejects.toThrow(/auth login/)
    const auth = await resolveAuthProvider({
      store: storeWith({ credentials: true }),
      provider: 'public-api',
    })
    expect(auth.provider).toBe('public-api')
  })

  it('explains both login paths when nothing is configured', async () => {
    await expect(resolveAuthProvider({ store: storeWith({}) })).rejects.toThrow(/auth login/)
    await expect(resolveAuthProvider({ store: storeWith({}) })).rejects.toThrow(/session/i)
  })
})
