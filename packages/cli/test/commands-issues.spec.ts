import { beforeEach, describe, expect, it, vi } from 'vitest'

const client = {
  provider: 'session',
  listIssueGroups: vi.fn(),
  getIssueGroup: vi.fn(),
  listIssues: vi.fn(),
  listRepositories: vi.fn(),
  getIssueCounts: vi.fn(),
  scanRepository: vi.fn(),
  ignoreIssue: vi.fn(),
  snoozeIssue: vi.fn(),
  ignoreIssueGroup: vi.fn(),
  snoozeIssueGroup: vi.fn(),
}
vi.mock('../src/auth/provider.ts', () => ({
  resolveAuthProvider: vi.fn(async () => ({ provider: 'session', sessionCookie: 'auth=x' })),
}))
vi.mock('../src/api/index.ts', () => ({ createAikidoClient: vi.fn(() => client) }))
const { issuesListCommand, issueIgnoreCommand, issueSnoozeCommand } = await import(
  '../src/commands/issues.ts'
)
const { reposListCommand } = await import('../src/commands/repos.ts')
const { scanTriggerCommand } = await import('../src/commands/scan.ts')

function ctx(cmd: unknown, args: Record<string, unknown>) {
  return { rawArgs: [], args, cmd } as never
}
const issue = {
  id: 101,
  groupId: 11,
  type: 'sast',
  status: 'open',
  severity: 'critical',
  severityScore: 91,
  title: 'SQL injection',
  file: 'src/db.ts',
  startLine: 12,
  endLine: 18,
  repoId: 1,
  repoName: 'bro',
  cweIds: [],
  raw: {},
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  client.listRepositories.mockResolvedValue([{ id: 3900932, name: 'bro', raw: {} }])
  client.listIssues.mockResolvedValue([issue])
})

describe('issues commands', () => {
  it('prints flattened issues as JSON with file lines', async () => {
    await issuesListCommand.run!(ctx(issuesListCommand, { repo: 'bro', json: true }))
    expect(client.listRepositories).toHaveBeenCalled()
    expect(client.listIssues).toHaveBeenCalledWith(expect.objectContaining({ repoId: 3900932 }))
    const output = vi.mocked(console.log).mock.calls[0]![0] as string
    const rows = JSON.parse(output)
    expect(rows[0]).toMatchObject({
      id: 101,
      file: 'src/db.ts',
      startLine: 12,
      severity: 'critical',
    })
  })

  it('prints aligned human rows including file:line', async () => {
    await issuesListCommand.run!(ctx(issuesListCommand, { repo: 'bro' }))
    const output = vi.mocked(console.log).mock.calls.flat().join('\n')
    expect(output).toContain('critical')
    expect(output).toContain('sast')
    expect(output).toContain('SQL injection')
    expect(output).toContain('src/db.ts:12')
  })

  it('ignores an issue with a reason', async () => {
    await issueIgnoreCommand.run!(ctx(issueIgnoreCommand, { id: '101', reason: 'accepted risk' }))
    expect(client.ignoreIssue).toHaveBeenCalledWith(101, 'accepted risk')
  })

  it('parses ISO snooze timestamps and supports group mutations', async () => {
    await issueSnoozeCommand.run!(
      ctx(issueSnoozeCommand, {
        id: '11',
        group: true,
        until: '2030-01-01T00:00:00Z',
        reason: 'later',
      }),
    )
    expect(client.snoozeIssueGroup).toHaveBeenCalledWith(
      11,
      Math.floor(Date.parse('2030-01-01T00:00:00Z') / 1000),
      'later',
    )
  })
})

describe('repos and scan commands', () => {
  it('lists repositories as JSON', async () => {
    await reposListCommand.run!(ctx(reposListCommand, { json: true }))
    expect(JSON.parse(vi.mocked(console.log).mock.calls[0]![0] as string)[0]).toMatchObject({
      id: 3900932,
      name: 'bro',
    })
  })

  it('resolves repo names before triggering scans', async () => {
    client.scanRepository.mockResolvedValue(undefined)
    await scanTriggerCommand.run!(ctx(scanTriggerCommand, { repo: 'bro' }))
    expect(client.scanRepository).toHaveBeenCalledWith(3900932, {
      sast: true,
      iac: true,
      secrets: true,
    })
  })
})
