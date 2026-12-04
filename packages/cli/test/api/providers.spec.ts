import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createPublicApiClient } from '../../src/api/public.ts'
import { createSessionApiClient } from '../../src/api/session.ts'
import { AikidoApiError, severityFromScore } from '../../src/api/types.ts'

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    text: () => Promise.resolve(JSON.stringify(body)),
  } as Response
}

const publicGroup = {
  id: 11,
  title: 'SQL injection',
  description: 'desc',
  type: 'sast',
  group_status: 'new',
  severity_score: 91,
  severity: 'critical',
  time_to_fix_minutes: 30,
  locations: [{ id: 3900932, name: 'bro', type: 'repository' }],
  how_to_fix: 'fix',
  related_cve_ids: [],
}

const internalIssue = {
  id: 101,
  type: 'sast',
  status: 'open',
  aikido_priority: 91,
  title: 'SQL injection',
  file: 'src/db.ts',
  start_line: 12,
  end_line: 18,
  repo_id: 3900932,
  scm_repo_name: 'bro',
  rule_id: 'sast/sql',
  cwe_classes: ['CWE-89'],
  description: 'desc',
  remediation: 'fix',
}

describe('severity mapping', () => {
  it('uses Aikido documented score bands', () => {
    expect(severityFromScore(100)).toBe('critical')
    expect(severityFromScore(90)).toBe('critical')
    expect(severityFromScore(89)).toBe('high')
    expect(severityFromScore(70)).toBe('high')
    expect(severityFromScore(69)).toBe('medium')
    expect(severityFromScore(40)).toBe('medium')
    expect(severityFromScore(39)).toBe('low')
  })
})

describe('public API client', () => {
  const originalFetch = globalThis.fetch
  let fetchMock: ReturnType<typeof vi.fn>
  beforeEach(() => {
    fetchMock = vi.fn()
    globalThis.fetch = fetchMock as unknown as typeof fetch
  })
  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('requests open issue groups with bearer auth, filters, and pagination', async () => {
    fetchMock.mockResolvedValue(json([publicGroup], 200, { 'X-Has-Next-Page': 'false' }))
    const client = createPublicApiClient({
      tokenProvider: { getToken: vi.fn(async () => 'token'), invalidate: vi.fn() },
      baseUrl: 'https://api.example',
    })
    const page = await client.listIssueGroups({ repoId: 3900932, page: 2, perPage: 50 })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(
      'https://api.example/open-issue-groups?filter_repo_id=3900932&page=2&per_page=50',
    )
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer token')
    expect(page.items[0]).toMatchObject({
      id: 11,
      title: 'SQL injection',
      severity: 'critical',
      severityScore: 91,
    })
    expect(page.hasNextPage).toBe(false)
  })

  it('classifies 402 as a plan capability error without leaking the token', async () => {
    fetchMock.mockResolvedValue(json({ message: 'payment required' }, 402))
    const client = createPublicApiClient({
      tokenProvider: { getToken: vi.fn(async () => 'secret-token'), invalidate: vi.fn() },
      baseUrl: 'https://api.example',
    })
    const err = await client.listIssueGroups().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(AikidoApiError)
    expect((err as AikidoApiError).kind).toBe('plan')
    expect((err as Error).message).not.toContain('secret-token')
  })

  it('uses documented write and scan endpoint shapes', async () => {
    fetchMock.mockResolvedValue(json({}, 204))
    const client = createPublicApiClient({
      tokenProvider: { getToken: vi.fn(async () => 'token'), invalidate: vi.fn() },
      baseUrl: 'https://api.example',
    })
    await client.ignoreIssue(123, 'accepted risk')
    await client.snoozeIssue(123, 1_800_000_000, 'later')
    await client.scanRepository(3900932, { sast: true, iac: false, secrets: true })
    const calls = fetchMock.mock.calls as [string, RequestInit][]
    expect(calls[0]![0]).toBe('https://api.example/issues/123/ignore')
    expect(calls[0]![1].method).toBe('PUT')
    expect(JSON.parse(String(calls[0]![1].body))).toEqual({ reason: 'accepted risk' })
    expect(calls[1]![0]).toBe('https://api.example/issues/123/snooze')
    expect(JSON.parse(String(calls[1]![1].body))).toMatchObject({
      snooze_until: 1_800_000_000,
      reason: 'later',
    })
    expect(calls[2]![0]).toBe(
      'https://api.example/repositories/code/3900932/scan?include_sast_scan=true&include_iac_scan=false&include_secrets_scan=true',
    )
    expect(calls[2]![1].method).toBe('POST')
  })
})

describe('session API client', () => {
  const originalFetch = globalThis.fetch
  let fetchMock: ReturnType<typeof vi.fn>
  beforeEach(() => {
    fetchMock = vi.fn()
    globalThis.fetch = fetchMock as unknown as typeof fetch
  })
  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('discovers the workspace, strips non-auth cookies, and sends x-group-id', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ accessible_groups: [{ id: 181100, name: 'workspace' }] }))
      .mockResolvedValueOnce(json({ grouped_issues: [], might_have_next_page: false }))
    const client = createSessionApiClient({
      cookie: 'auth=jwt; cf_clearance=cloudflare; other=x',
      baseUrl: 'https://app.example/api',
    })
    await client.listIssueGroups({ repoId: 3900932 })
    const first = fetchMock.mock.calls[0] as [string, RequestInit]
    const second = fetchMock.mock.calls[1] as [string, RequestInit]
    expect(first[0]).toBe('https://app.example/api/user/listAllAccessibleGroups')
    expect((first[1].headers as Record<string, string>).Cookie).toBe('auth=jwt')
    expect(second[0]).toContain('https://app.example/api/issues/listGroupedIssues?')
    expect((second[1].headers as Record<string, string>)['X-GROUP-ID']).toBe('181100')
    expect((second[1].headers as Record<string, string>).Cookie).toBe('auth=jwt')
    expect((second[1].headers as Record<string, string>)['x-cph']).toBeUndefined()
  })

  it('deduplicates concurrent workspace discovery', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ accessible_groups: [{ id: 181100 }] }))
      .mockResolvedValue(json({ grouped_issues: [], might_have_next_page: false }))
    const client = createSessionApiClient({
      cookie: 'auth=jwt',
      baseUrl: 'https://app.example/api',
    })
    await Promise.all([client.listIssueGroups(), client.listIssueGroups()])
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).includes('listAllAccessibleGroups')),
    ).toHaveLength(1)
  })

  it('normalizes grouped details into unmasked issue instances with file lines', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ accessible_groups: [{ id: 181100 }] }))
      .mockResolvedValueOnce(
        json({
          details: {
            id: 11,
            package_name: 'SQL injection',
            type: 'sast',
            status: 'open',
            aikido_priority: 91,
            time_to_fix: 30,
            issues: [internalIssue],
          },
        }),
      )
    const client = createSessionApiClient({
      cookie: 'auth=jwt',
      baseUrl: 'https://app.example/api',
    })
    const group = await client.getIssueGroup(11, { repoId: 3900932 })
    expect(group).toMatchObject({
      id: 11,
      title: 'SQL injection',
      severity: 'critical',
      severityScore: 91,
      issueCount: 1,
    })
    expect(group.issues[0]).toMatchObject({
      id: 101,
      groupId: 11,
      file: 'src/db.ts',
      startLine: 12,
      endLine: 18,
      repoName: 'bro',
      cweIds: ['CWE-89'],
    })
  })

  it('uses the internal issue action endpoint for ignore mutations', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ accessible_groups: [{ id: 181100 }] }))
      .mockResolvedValueOnce(json({}, 204))
    const client = createSessionApiClient({
      cookie: 'auth=jwt',
      baseUrl: 'https://app.example/api',
    })
    await client.ignoreIssue(1, 'accepted risk')
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit]
    expect(url).toBe('https://app.example/api/issues/actions/ignore')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(String(init.body))).toEqual({
      single_issue_id: 1,
      reason: 'accepted risk',
      is_marked_as_false_positive: 0,
    })
  })
})
