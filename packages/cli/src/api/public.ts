import { createHttpClient } from './http.ts'
import type {
  AikidoApiClient,
  IssueCounts,
  IssueFilter,
  IssueGroup,
  IssueInstance,
  IssueLocation,
  Page,
  PublicClientOptions,
  Repository,
  ScanOptions,
} from './types.ts'
import { normalizeSeverity } from './types.ts'

export const DEFAULT_PUBLIC_API_URL = 'https://app.aikido.dev/api/public/v1'
export const ENV_PUBLIC_API_URL = 'AIKIDO_PUBLIC_API_URL'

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

function normalizePublicIssue(raw: RecordValue, groupId?: number): IssueInstance {
  const meta = obj(raw.issue_type_metadata)
  const score = num(raw.severity_score)
  const file = str(meta.file_path) ?? str(meta.file) ?? str(raw.affected_file)
  return {
    id: num(raw.id) ?? 0,
    groupId: num(raw.group_id) ?? groupId,
    type: str(raw.type) ?? 'unknown',
    status: str(raw.status) ?? 'unknown',
    severity: normalizeSeverity(raw.severity, score),
    severityScore: score,
    title: str(raw.title) ?? str(raw.rule) ?? str(raw.affected_package),
    file,
    startLine: num(meta.start_line) ?? num(raw.start_line),
    endLine: num(meta.end_line) ?? num(raw.end_line),
    repoId: num(raw.code_repo_id) ?? num(raw.repo_id),
    repoName: str(raw.code_repo_name) ?? str(raw.repo_name),
    rule: str(raw.rule) ?? undefined,
    cweIds: arr(raw.related_cwe_ids)
      .map(String)
      .concat(str(raw.cwe_id) ? [String(raw.cwe_id)] : []),
    description: str(raw.description),
    remediation: str(raw.how_to_fix),
    raw,
  }
}

function normalizePublicGroup(raw: RecordValue): IssueGroup {
  const score = num(raw.severity_score)
  return {
    id: num(raw.id) ?? 0,
    title: str(raw.title) ?? `Issue group ${num(raw.id) ?? 0}`,
    type: str(raw.type) ?? 'unknown',
    status: str(raw.group_status) ?? str(raw.status) ?? 'unknown',
    severity: normalizeSeverity(raw.severity, score),
    severityScore: score,
    timeToFixMinutes: num(raw.time_to_fix_minutes),
    locations: arr(raw.locations).map((location): IssueLocation => {
      const value = obj(location)
      return { id: num(value.id) ?? 0, name: str(value.name) ?? '', type: str(value.type) ?? '' }
    }),
    issues: arr(raw.issues).map((issue) => normalizePublicIssue(obj(issue), num(raw.id))),
    description: str(raw.description),
    remediation: str(raw.how_to_fix),
    raw,
  }
}

function normalizeRepository(raw: RecordValue): Repository {
  return {
    id: num(raw.id) ?? 0,
    name: str(raw.name) ?? '',
    url: str(raw.url),
    provider: str(raw.provider),
    branch: str(raw.branch),
    lastScannedAt: num(raw.last_scanned_at),
    raw,
  }
}

function countsBucket(raw: unknown): {
  critical: number
  high: number
  medium: number
  low: number
  all: number
} {
  const value = obj(raw)
  return {
    critical: num(value.critical) ?? 0,
    high: num(value.high) ?? 0,
    medium: num(value.medium) ?? 0,
    low: num(value.low) ?? 0,
    all: num(value.all) ?? 0,
  }
}

function publicBaseUrl(): string {
  return process.env[ENV_PUBLIC_API_URL] || DEFAULT_PUBLIC_API_URL
}

export function createPublicApiClient(options: PublicClientOptions): AikidoApiClient {
  const http = createHttpClient({
    baseUrl: options.baseUrl ?? publicBaseUrl(),
    fetchImpl: options.fetchImpl,
    headers: async () => ({ Authorization: `Bearer ${await options.tokenProvider.getToken()}` }),
  })

  async function mutation(path: string, body: Record<string, unknown>): Promise<void> {
    await http.request(path, { method: 'PUT', body, expectedStatuses: [200, 204] })
  }

  return {
    provider: 'public-api',

    async listIssueGroups(filter: IssueFilter = {}): Promise<Page<IssueGroup>> {
      const page = filter.page ?? 0
      const raw = await http.request<unknown[]>('open-issue-groups', {
        query: {
          filter_repo_id: filter.repoId,
          filter_repo_name: filter.repoName,
          filter_status: filter.status,
          filter_issue_type: filter.type,
          page,
          per_page: filter.perPage,
        },
      })
      return {
        items: arr(raw).map((item) => normalizePublicGroup(obj(item))),
        hasNextPage: false,
        page,
      }
    },

    async getIssueGroup(id: number): Promise<IssueGroup> {
      const raw = await http.request<unknown>(`issues/groups/${id}`)
      return normalizePublicGroup(obj(raw))
    },

    async listIssues(filter: IssueFilter = {}): Promise<IssueInstance[]> {
      const raw = await http.request<unknown>('issues/export', {
        query: {
          filter_repo_id: filter.repoId,
          filter_repo_name: filter.repoName,
          filter_status: filter.status,
          filter_issue_type: filter.type,
          page: filter.page ?? 0,
          per_page: filter.perPage ?? 500,
        },
      })
      const rows = Array.isArray(raw) ? raw : arr(obj(raw).issues)
      return rows.map((item) => normalizePublicIssue(obj(item)))
    },

    async listRepositories(): Promise<Repository[]> {
      const raw = await http.request<unknown>('repositories/code')
      const rows = Array.isArray(raw) ? raw : arr(obj(raw).repositories)
      return rows.map((item) => normalizeRepository(obj(item)))
    },

    async getIssueCounts(filter: { repoId?: number } = {}): Promise<IssueCounts> {
      const raw = await http.request<unknown>('issues/counts', {
        query: { filter_repo_id: filter.repoId },
      })
      const value = obj(raw)
      return {
        issueGroups: countsBucket(value.issue_groups),
        issues: countsBucket(value.issues),
        raw,
      }
    },

    async scanRepository(id: number, scan: ScanOptions = {}): Promise<void> {
      await http.request(`repositories/code/${id}/scan`, {
        method: 'POST',
        query: {
          include_sast_scan: scan.sast,
          include_iac_scan: scan.iac,
          include_secrets_scan: scan.secrets,
        },
        expectedStatuses: [200, 204],
      })
    },

    async ignoreIssue(id: number, reason?: string): Promise<void> {
      await mutation(`issues/${id}/ignore`, reason === undefined ? {} : { reason })
    },
    async snoozeIssue(id: number, until: number, reason?: string): Promise<void> {
      await mutation(`issues/${id}/snooze`, {
        snooze_until: until,
        ...(reason === undefined ? {} : { reason }),
      })
    },
    async ignoreIssueGroup(id: number, reason?: string): Promise<void> {
      await mutation(`issues/groups/${id}/ignore`, reason === undefined ? {} : { reason })
    },
    async snoozeIssueGroup(id: number, until: number, reason?: string): Promise<void> {
      await mutation(`issues/groups/${id}/snooze`, {
        snooze_until: until,
        ...(reason === undefined ? {} : { reason }),
      })
    },
  }
}
