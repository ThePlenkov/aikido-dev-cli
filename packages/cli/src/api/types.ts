import type { OAuthTokenProvider } from '../auth/oauth.ts'

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'unknown'
export type ApiProviderId = 'public-api' | 'session'

export interface IssueLocation {
  id: number
  name: string
  type: string
}

export interface IssueInstance {
  id: number
  groupId?: number
  type: string
  status: string
  severity: Severity
  severityScore?: number
  title?: string
  file?: string
  startLine?: number
  endLine?: number
  repoId?: number
  repoName?: string
  rule?: string
  cweIds: string[]
  description?: string
  remediation?: string
  raw: unknown
}

export interface IssueGroup {
  id: number
  title: string
  type: string
  status: string
  severity: Severity
  severityScore?: number
  timeToFixMinutes?: number
  locations: IssueLocation[]
  issues: IssueInstance[]
  issueCount?: number
  description?: string
  remediation?: string
  raw: unknown
}

export interface Repository {
  id: number
  name: string
  url?: string
  provider?: string
  branch?: string
  lastScannedAt?: number
  raw: unknown
}

export interface IssueCountsBucket {
  critical: number
  high: number
  medium: number
  low: number
  all: number
}

export interface IssueCounts {
  issueGroups: IssueCountsBucket
  issues: IssueCountsBucket
  raw: unknown
}

export interface IssueFilter {
  repoId?: number
  repoName?: string
  page?: number
  perPage?: number
  status?: string
  type?: string
}

export interface Page<T> {
  items: T[]
  hasNextPage: boolean
  page: number
}

export interface ScanOptions {
  sast?: boolean
  iac?: boolean
  secrets?: boolean
}

export interface AikidoApiClient {
  readonly provider: ApiProviderId
  listIssueGroups(filter?: IssueFilter): Promise<Page<IssueGroup>>
  getIssueGroup(id: number, filter?: IssueFilter): Promise<IssueGroup>
  listIssues(filter?: IssueFilter): Promise<IssueInstance[]>
  listRepositories(filter?: { repoName?: string }): Promise<Repository[]>
  getIssueCounts(filter?: { repoId?: number }): Promise<IssueCounts>
  scanRepository(id: number, options?: ScanOptions): Promise<void>
  ignoreIssue(id: number, reason?: string): Promise<void>
  snoozeIssue(id: number, until: number, reason?: string): Promise<void>
  ignoreIssueGroup(id: number, reason?: string): Promise<void>
  snoozeIssueGroup(id: number, until: number, reason?: string): Promise<void>
}

export interface PublicClientOptions {
  tokenProvider: OAuthTokenProvider
  baseUrl?: string
  fetchImpl?: typeof fetch
}

export interface SessionClientOptions {
  cookie: string
  baseUrl?: string
  workspaceId?: number
  fetchImpl?: typeof fetch
}

export type ApiErrorKind =
  | 'auth'
  | 'plan'
  | 'rate-limit'
  | 'not-found'
  | 'server'
  | 'network'
  | 'invalid-response'
  | 'unsupported'

export class AikidoApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status?: number
  readonly retryAfterSeconds?: number

  constructor(
    kind: ApiErrorKind,
    message: string,
    options: { status?: number; retryAfterSeconds?: number } = {},
  ) {
    super(message)
    this.name = 'AikidoApiError'
    this.kind = kind
    this.status = options.status
    this.retryAfterSeconds = options.retryAfterSeconds
  }
}

export function severityFromScore(score: number | undefined): Severity {
  if (score === undefined || !Number.isFinite(score) || score <= 0) return 'unknown'
  if (score >= 90) return 'critical'
  if (score >= 70) return 'high'
  if (score >= 40) return 'medium'
  return 'low'
}

export function normalizeSeverity(value: unknown, score?: number): Severity {
  if (value === 'critical' || value === 'high' || value === 'medium' || value === 'low')
    return value
  return severityFromScore(score)
}
