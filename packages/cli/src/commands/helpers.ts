import type { AikidoApiClient } from '../api/index.ts'
import { createAikidoClient } from '../api/index.ts'
import type { AuthProviderId } from '../auth/provider.ts'
import { resolveAuthProvider } from '../auth/provider.ts'

export function authProviderArg(value: unknown): AuthProviderId | undefined {
  if (value === undefined) return undefined
  if (value === 'public-api' || value === 'session') return value
  throw new Error('--auth-provider must be one of: public-api, session')
}

export async function clientFromArgs(args: Record<string, unknown>): Promise<AikidoApiClient> {
  const explicitProvider = authProviderArg(args['auth-provider'] ?? args.authProvider)
  const auth = await resolveAuthProvider({ provider: explicitProvider })
  return createAikidoClient(auth)
}

export async function resolveRepoId(
  client: AikidoApiClient,
  repo: unknown,
): Promise<number | undefined> {
  if (repo === undefined || repo === '') return undefined
  const text = String(repo)
  if (/^\d+$/.test(text)) return Number(text)
  const repos = await client.listRepositories()
  const needle = text.toLowerCase()
  const match = repos.find(
    (item) =>
      item.name.toLowerCase() === needle || `${item.name}`.toLowerCase().endsWith(`/${needle}`),
  )
  if (!match) throw new Error(`No active Aikido code repository matches ${JSON.stringify(text)}`)
  return match.id
}

export function requiredId(value: unknown): number {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw new Error('Issue id must be a positive integer')
  return id
}

export function parseUntil(value: unknown): number {
  if (typeof value !== 'string' || value.length === 0)
    throw new Error('--until is required (unix seconds or ISO timestamp)')
  if (/^\d+$/.test(value)) return Number(value)
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) throw new Error(`Invalid --until timestamp: ${value}`)
  return Math.floor(ms / 1000)
}

export async function withClient<T>(
  args: Record<string, unknown>,
  operation: (client: AikidoApiClient) => Promise<T>,
): Promise<T> {
  const explicitProvider = authProviderArg(args['auth-provider'] ?? args.authProvider)
  const auth = await resolveAuthProvider({ provider: explicitProvider })
  const client = createAikidoClient(auth)
  try {
    return await operation(client)
  } catch (err) {
    const isPlanError =
      err instanceof Error && 'kind' in err && (err as { kind?: unknown }).kind === 'plan'
    if (client.provider !== 'public-api' || !isPlanError || explicitProvider !== undefined)
      throw err
    try {
      const sessionAuth = await resolveAuthProvider({ provider: 'session' })
      console.error(
        'Public findings API is unavailable on this workspace plan; using the configured browser session provider.',
      )
      return await operation(createAikidoClient(sessionAuth))
    } catch {
      throw err
    }
  }
}
