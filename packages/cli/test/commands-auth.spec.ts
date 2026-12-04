import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockStore = {
  getCredentials: vi.fn(),
  setCredentials: vi.fn(),
  clearCredentials: vi.fn(),
  getSessionCookie: vi.fn(),
  setSessionCookie: vi.fn(),
  clearSessionCookie: vi.fn(),
  getCachedToken: vi.fn(),
  setCachedToken: vi.fn(),
  clearCachedToken: vi.fn(),
  clearAll: vi.fn(),
}
const mockPrompt = vi.fn()
const mockPromptSecret = vi.fn()

vi.mock('../src/auth/store.ts', () => ({ createAuthStore: () => mockStore }))
vi.mock('../src/auth/prompt.ts', () => ({ promptText: mockPrompt, promptSecret: mockPromptSecret }))

const { loginCommand, logoutCommand, statusCommand } = await import('../src/commands/auth.ts')

function ctx(cmd: unknown, args: Record<string, unknown> = {}) {
  return { rawArgs: [], args, cmd } as never
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

describe('auth commands', () => {
  it('login stores prompted public API credentials without echoing the secret', async () => {
    mockPrompt.mockResolvedValue('client-id')
    mockPromptSecret.mockResolvedValue('client-secret')
    await loginCommand.run!(ctx(loginCommand, { provider: 'public-api' }))
    expect(mockStore.setCredentials).toHaveBeenCalledWith({
      clientId: 'client-id',
      clientSecret: 'client-secret',
    })
    const output = vi.mocked(console.log).mock.calls.flat().join('\n')
    expect(output).not.toContain('client-secret')
    expect(output).toContain('credentials')
  })

  it('login --provider session stores a pasted cookie without echoing it', async () => {
    mockPromptSecret.mockResolvedValue('auth=session; cf_clearance=x')
    await loginCommand.run!(ctx(loginCommand, { provider: 'session' }))
    expect(mockStore.setSessionCookie).toHaveBeenCalledWith('auth=session; cf_clearance=x')
    const output = vi.mocked(console.log).mock.calls.flat().join('\n')
    expect(output).not.toContain('cf_clearance=x')
    expect(output).toContain('session')
  })

  it('status reports both provider configuration states and token expiry without secrets', async () => {
    mockStore.getCredentials.mockResolvedValue({ clientId: 'id', clientSecret: 'secret' })
    mockStore.getSessionCookie.mockResolvedValue('auth=x')
    mockStore.getCachedToken.mockResolvedValue({
      accessToken: 'token',
      tokenType: 'bearer',
      expiresAt: 123,
    })
    await statusCommand.run!(ctx(statusCommand, {}))
    const output = vi.mocked(console.log).mock.calls.flat().join('\n')
    expect(output).toContain('public-api: configured')
    expect(output).toContain('session: configured')
    expect(output).not.toContain('secret')
    expect(output).not.toContain('auth=x')
  })

  it('logout clears only the selected provider or all providers by default', async () => {
    await logoutCommand.run!(ctx(logoutCommand, { provider: 'session' }))
    expect(mockStore.clearSessionCookie).toHaveBeenCalled()
    expect(mockStore.clearCredentials).not.toHaveBeenCalled()

    vi.clearAllMocks()
    await logoutCommand.run!(ctx(logoutCommand, {}))
    expect(mockStore.clearAll).toHaveBeenCalled()
  })
})
