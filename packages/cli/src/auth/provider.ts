import type { OAuthTokenProvider } from './oauth.ts'
import { createOAuthTokenProvider } from './oauth.ts'
import type { AuthStore } from './store.ts'
import { createAuthStore } from './store.ts'

export type AuthProviderId = 'public-api' | 'session'

export interface ResolvedAuthProvider {
  provider: AuthProviderId
  tokenProvider?: OAuthTokenProvider
  sessionCookie?: string
}

export interface ResolveAuthOptions {
  provider?: AuthProviderId
  store?: AuthStore
  configDir?: string
}

export async function resolveAuthProvider(
  options: ResolveAuthOptions = {},
): Promise<ResolvedAuthProvider> {
  const store = options.store ?? createAuthStore(options.configDir)
  const credentials = await store.getCredentials()
  const sessionCookie = await store.getSessionCookie()

  if (options.provider === 'public-api') {
    if (!credentials) {
      throw new Error('Aikido public API credentials are not configured. Run `aikido auth login`.')
    }
    return { provider: 'public-api', tokenProvider: createOAuthTokenProvider({ store }) }
  }

  if (options.provider === 'session') {
    if (!sessionCookie) {
      throw new Error(
        'Aikido browser session is not configured. Run `aikido auth login --provider session`.',
      )
    }
    return { provider: 'session', sessionCookie }
  }

  if (credentials) {
    return { provider: 'public-api', tokenProvider: createOAuthTokenProvider({ store }) }
  }
  if (sessionCookie) {
    return { provider: 'session', sessionCookie }
  }
  throw new Error(
    'No Aikido auth provider is configured. Run `aikido auth login` for the public API or `aikido auth login --provider session` for a browser session.',
  )
}
