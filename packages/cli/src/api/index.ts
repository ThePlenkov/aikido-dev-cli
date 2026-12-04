import type { ResolvedAuthProvider } from '../auth/provider.ts'
import { createPublicApiClient } from './public.ts'
import { createSessionApiClient } from './session.ts'
import type { AikidoApiClient } from './types.ts'

export type {
  AikidoApiClient,
  IssueCounts,
  IssueFilter,
  IssueGroup,
  IssueInstance,
  Page,
  Repository,
  ScanOptions,
  Severity,
} from './types.ts'
export { AikidoApiError, severityFromScore } from './types.ts'

export function createAikidoClient(auth: ResolvedAuthProvider): AikidoApiClient {
  if (auth.provider === 'session') {
    if (!auth.sessionCookie) throw new Error('Session auth was selected without a session cookie')
    return createSessionApiClient({ cookie: auth.sessionCookie })
  }
  if (!auth.tokenProvider)
    throw new Error('Public API auth was selected without an OAuth token provider')
  return createPublicApiClient({ tokenProvider: auth.tokenProvider })
}
