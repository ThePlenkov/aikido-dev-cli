import { fs, vol } from 'memfs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('node:fs/promises', () => fs.promises)

const { createAuthStore } = await import('../../src/auth/store.ts')

const DIR = '/config/aikido'

beforeEach(() => vol.reset())
afterEach(() => vol.reset())

describe('auth store', () => {
  it('returns undefined for missing credentials and session cookie', async () => {
    const store = createAuthStore(DIR)
    await expect(store.getCredentials()).resolves.toBeUndefined()
    await expect(store.getSessionCookie()).resolves.toBeUndefined()
    await expect(store.getCachedToken()).resolves.toBeUndefined()
  })

  it('writes credentials as snake_case JSON with owner-only permissions', async () => {
    const store = createAuthStore(DIR)
    await store.setCredentials({ clientId: 'id', clientSecret: 'secret' })
    expect(JSON.parse(fs.readFileSync(`${DIR}/credentials.json`, 'utf8') as string)).toEqual({
      client_id: 'id',
      client_secret: 'secret',
    })
    expect((fs.statSync(`${DIR}/credentials.json`).mode & 0o777).toString(8)).toBe('600')
    await expect(store.getCredentials()).resolves.toEqual({
      clientId: 'id',
      clientSecret: 'secret',
    })
  })

  it('stores the session cookie as a trimmed single-line secret file', async () => {
    const store = createAuthStore(DIR)
    await store.setSessionCookie('auth=abc; cf_clearance=def\n')
    expect(fs.readFileSync(`${DIR}/session-cookie.txt`, 'utf8')).toBe('auth=abc; cf_clearance=def')
    expect((fs.statSync(`${DIR}/session-cookie.txt`).mode & 0o777).toString(8)).toBe('600')
    await expect(store.getSessionCookie()).resolves.toBe('auth=abc; cf_clearance=def')
  })

  it('rejects an empty session cookie', async () => {
    const store = createAuthStore(DIR)
    await expect(store.setSessionCookie('  \n')).rejects.toThrow(/empty/i)
  })

  it('caches and clears OAuth tokens without exposing them in errors', async () => {
    const store = createAuthStore(DIR)
    await store.setCachedToken({ accessToken: 'token', tokenType: 'bearer', expiresAt: 123 })
    await expect(store.getCachedToken()).resolves.toEqual({
      accessToken: 'token',
      tokenType: 'bearer',
      expiresAt: 123,
    })
    await store.clearCachedToken()
    await expect(store.getCachedToken()).resolves.toBeUndefined()
  })

  it('rejects malformed credentials without echoing file contents', async () => {
    vol.fromJSON({ [`${DIR}/credentials.json`]: '{"client_id":"","client_secret":"x"}' })
    const store = createAuthStore(DIR)
    await expect(store.getCredentials()).rejects.toThrow(/invalid credentials/i)
    await store.getCredentials().catch((err: Error) => {
      expect(err.message).not.toContain('client_secret')
      expect(err.message).not.toContain('"x"')
    })
  })

  it('clearAll removes every auth artifact', async () => {
    const store = createAuthStore(DIR)
    await store.setCredentials({ clientId: 'id', clientSecret: 'secret' })
    await store.setSessionCookie('auth=abc')
    await store.setCachedToken({ accessToken: 'token', tokenType: 'bearer', expiresAt: 123 })
    await store.clearAll()
    await expect(store.getCredentials()).resolves.toBeUndefined()
    await expect(store.getSessionCookie()).resolves.toBeUndefined()
    await expect(store.getCachedToken()).resolves.toBeUndefined()
  })
})
