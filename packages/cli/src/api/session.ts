import { createHttpClient } from './http.ts'
import type {
  AikidoApiClient,
  IssueCounts,
  IssueFilter,
  IssueGroup,
  IssueInstance,
  Page,
  Repository,
  SessionClientOptions,
} from './types.ts'
import { AikidoApiError, severityFromScore } from './types.ts'

export const DEFAULT_INTERNAL_API_URL = 'https://app.aikido.dev/api'
export const ENV_INTERNAL_API_URL = 'AIKIDO_INTERNAL_API_URL'

type RecordValue = Record<string, unknown>

function obj(value: unknown): RecordValue {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as RecordValue) : {}
}
function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}
function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}
function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function authCookieOnly(cookie: string): string {
  return cookie
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith('auth='))
    .join('; ')
}

function internalBaseUrl(): string {
  return process.env[ENV_INTERNAL_API_URL] || DEFAULT_INTERNAL_API_URL
}

function issueQuery(
  filter: IssueFilter = {},
  minimize = false,
): Record<string, string | number | boolean> {
  return {
    filter_repo_id: filter.repoId ?? '',
    search_term: '',
    page: filter.page ?? 0,
    per_page: filter.perPage ?? 25,
    exclude_containers: false,
    dont_pass_team_context: false,
    filter_notes: 'all',
    exclude_old_closed_prs: true,
    minimize_response_size: minimize,
  }
}

function normalizeInternalIssue(raw: RecordValue, groupId: number): IssueInstance {
  const score = num(raw.aikido_priority)
  return {
    id: num(raw.id) ?? 0,
    groupId,
    type: str(raw.type) ?? 'unknown',
    status: str(raw.status) ?? 'unknown',
    severity: severityFromScore(score),
    severityScore: score,
    title: str(raw.title),
    file: str(raw.file),
    startLine: num(raw.start_line),
    endLine: num(raw.end_line),
    repoId: num(raw.repo_id) ?? num(raw.scm_repo_id),
    repoName: str(raw.scm_repo_name) ?? str(raw.repo_name),
    rule: str(raw.rule_id),
    cweIds: arr(raw.cwe_classes).map(String),
    description: str(raw.description),
    remediation: str(raw.remediation),
    raw,
  }
}

function normalizeInternalGroup(raw: RecordValue): IssueGroup {
  const score = num(raw.aikido_priority)
  const issues = arr(raw.issues).map((issue) =>
    normalizeInternalIssue(obj(issue), num(raw.id) ?? 0),
  )
  return {
    id: num(raw.id) ?? 0,
    title: str(raw.package_name) ?? `Issue group ${num(raw.id) ?? 0}`,
    type: str(raw.type) ?? 'unknown',
    status: str(raw.status) ?? 'unknown',
    severity: severityFromScore(score),
    severityScore: score,
    timeToFixMinutes: num(raw.time_to_fix),
    locations: [],
    issues,
    issueCount: issues.length,
    raw,
  }
}

function normalizeInternalRepository(raw: RecordValue): Repository {
  return {
    id: num(raw.id) ?? 0,
    name: str(raw.scm_repo_name) ?? str(raw.repo_path) ?? '',
    url: str(raw.scm_repo_url),
    provider: str(raw.scm_type),
    branch: str(raw.scm_repo_default_branch),
    lastScannedAt: num(raw.last_scanned_at),
    raw,
  }
}

function severityCount(raw: unknown): {
  critical: number
  high: number
  medium: number
  low: number
  all: number
} {
  const value = obj(raw)
  const critical = num(value.CRITICAL) ?? 0
  const high = num(value.HIGH) ?? 0
  const medium = num(value.MEDIUM) ?? 0
  const low = num(value.LOW) ?? 0
  return { critical, high, medium, low, all: critical + high + medium + low }
}

function unsupportedScan(): never {
  throw new AikidoApiError(
    'unsupported',
    'Scan triggers are not supported through the session provider yet. Configure public API credentials for scan triggers.',
  )
}

export function createSessionApiClient(options: SessionClientOptions): AikidoApiClient {
  const cookie = authCookieOnly(options.cookie)
  if (!cookie)
    throw new AikidoApiError(
      'auth',
      'The session cookie does not contain an auth=<JWT> cookie. Re-export it from browser devtools.',
    )
  let workspaceId = options.workspaceId
  const baseUrl = options.baseUrl ?? internalBaseUrl()

  let workspaceDiscovery: Promise<number> | undefined
  async function getWorkspaceId(): Promise<number> {
    if (workspaceId !== undefined) return workspaceId
    workspaceDiscovery ??= (async () => {
      const bootstrap = createHttpClient({
        baseUrl,
        fetchImpl: options.fetchImpl,
        headers: () => Promise.resolve({ Cookie: cookie }),
      })
      const raw = await bootstrap.request<unknown>('user/listAllAccessibleGroups')
      const groups = arr(obj(raw).accessible_groups).map(obj)
      const first = groups[0]
      const id = num(first?.id)
      if (id === undefined)
        throw new AikidoApiError(
          'auth',
          'No accessible Aikido workspace was found for this browser session.',
        )
      workspaceId = id
      return id
    })()
    return workspaceDiscovery
  }

  const http = createHttpClient({
    baseUrl,
    fetchImpl: options.fetchImpl,
    headers: async () => ({ Cookie: cookie, 'X-GROUP-ID': String(await getWorkspaceId()) }),
  })

  return {
    provider: 'session',

    async listIssueGroups(filter: IssueFilter = {}): Promise<Page<IssueGroup>> {
      const raw = await http.request<unknown>('issues/listGroupedIssues', {
        query: issueQuery(filter, true),
      })
      const value = obj(raw)
      return {
        items: arr(value.grouped_issues).map((group) => normalizeInternalGroup(obj(group))),
        hasNextPage: value.might_have_next_page === true,
        page: filter.page ?? 0,
      }
    },

    async getIssueGroup(id: number, filter: IssueFilter = {}): Promise<IssueGroup> {
      const raw = await http.request<unknown>(`issues/${id}/detailGroupedIssues`, {
        query: issueQuery(filter, false),
      })
      return normalizeInternalGroup(obj(obj(raw).details))
    },

    async listIssues(filter: IssueFilter = {}): Promise<IssueInstance[]> {
      const groups = await this.listIssueGroups({ ...filter, perPage: filter.perPage ?? 25 })
      const detailed = await Promise.all(
        groups.items.map((group) => this.getIssueGroup(group.id, filter)),
      )
      return detailed.flatMap((detail, index) => {
        // Grouped-list rows are the authoritative open membership. Detail responses are
        // unmasked, but also include historical closed/ignored occurrences.
        const memberIds = new Set((groups.items[index]?.issues ?? []).map((issue) => issue.id))
        return detail.issues.filter((issue) => memberIds.has(issue.id))
      })
    },

    async listRepositories(): Promise<Repository[]> {
      const raw = await http.request<unknown>('scm_integrations/repos/listIntegrationRepos', {
        query: { return_active_only: 1 },
      })
      return arr(obj(raw).integration_repos).map((repo) => normalizeInternalRepository(obj(repo)))
    },

    async getIssueCounts(): Promise<IssueCounts> {
      const [groups, issues] = await Promise.all([
        http.request<unknown>('issues/countBySeverity'),
        http.request<unknown>('issues/countSingleBySeverity'),
      ])
      return {
        issueGroups: severityCount(groups),
        issues: severityCount(issues),
        raw: { groups, issues },
      }
    },

    async scanRepository(): Promise<void> {
      unsupportedScan()
    },

    async ignoreIssue(id: number, reason?: string): Promise<void> {
      await http.request('issues/actions/ignore', {
        method: 'PUT',
        body: { single_issue_id: id, reason, is_marked_as_false_positive: 0 },
        expectedStatuses: [200, 204],
      })
    },
    async snoozeIssue(id: number, until: number, reason?: string): Promise<void> {
      await http.request('issues/actions/snooze', {
        method: 'PUT',
        body: { single_issue_id: id, snooze_until_timestamp: until, reason },
        expectedStatuses: [200, 204],
      })
    },
    async ignoreIssueGroup(id: number, reason?: string): Promise<void> {
      await http.request('issues/actions/ignoreGroup', {
        method: 'PUT',
        body: {
          issue_group_id: id,
          reason,
          filter_repo_id: -1,
          filter_image_id: -1,
          filter_cloud_id: -1,
          filter_domain_id: -1,
          is_marked_as_false_positive: 0,
          filter_instance_group_id: -1,
        },
        expectedStatuses: [200, 204],
      })
    },
    async snoozeIssueGroup(id: number, until: number, reason?: string): Promise<void> {
      await http.request('issues/actions/snoozeGroup', {
        method: 'PUT',
        body: {
          issue_group_id: id,
          snooze_until_timestamp: until,
          reason,
          filter_repo_id: -1,
          filter_image_id: -1,
          filter_cloud_id: -1,
          filter_domain_id: -1,
          filter_instance_group_id: -1,
          extend_snooze: false,
        },
        expectedStatuses: [200, 204],
      })
    },
  }
}
