import { z } from 'zod'

import type { AikidoCredentials, AuthStore, CachedToken } from './store.ts'

export interface OAuthToken {
  accessToken: string
  tokenType: string
  expiresIn: number
}

export interface TokenRequestOptions {
  tokenUrl?: string
  fetchImpl?: typeof fetch
}

export interface TokenProviderOptions {
  store: AuthStore
  tokenUrl?: string
  refreshMarginMs?: number
  now?: () => number
  fetchImpl?: typeof fetch
}

export interface OAuthTokenProvider {
  getToken(options?: { forceRefresh?: boolean }): Promise<string>
  invalidate(): Promise<void>
}

export const DEFAULT_OAUTH_TOKEN_URL = 'https://app.aikido.dev/api/oauth/token'
export const ENV_OAUTH_TOKEN_URL = 'AIKIDO_OAUTH_TOKEN_URL'

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().min(1),
  expires_in: z.number().int().positive(),
})

export class OAuthTokenError extends Error {
  readonly code: string | undefined
  readonly status: number | undefined

  constructor(message: string, options: { code?: string; status?: number } = {}) {
    super(message)
    this.name = 'OAuthTokenError'
    this.code = options.code
    this.status = options.status
  }
}

export function oauthTokenUrl(): string {
  return process.env[ENV_OAUTH_TOKEN_URL] || DEFAULT_OAUTH_TOKEN_URL
}

function basicAuth(credentials: AikidoCredentials): string {
  return `Basic ${Buffer.from(`${credentials.clientId}:${credentials.clientSecret}`).toString('base64')}`
}

async function readError(bodyText: string): Promise<{ code?: string; description?: string }> {
  try {
    const body = JSON.parse(bodyText) as { error?: unknown; error_description?: unknown }
    return {
      code: typeof body.error === 'string' ? body.error : undefined,
      description: typeof body.error_description === 'string' ? body.error_description : undefined,
    }
  } catch {
    return {}
  }
}

export async function requestClientCredentialsToken(
  credentials: AikidoCredentials,
  options: TokenRequestOptions = {},
): Promise<OAuthToken> {
  const url = options.tokenUrl ?? oauthTokenUrl()
  const fetchImpl = options.fetchImpl ?? fetch
  let response: Response
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: basicAuth(credentials),
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(15_000),
    })
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    throw new OAuthTokenError(`OAuth token request failed: ${detail}`)
  }

  const text = await response.text()
  if (!response.ok) {
    const oauthError = await readError(text)
    const code = oauthError.code ?? `http_${response.status}`
    throw new OAuthTokenError(`OAuth token request rejected: ${code}`, {
      code,
      status: response.status,
    })
  }

  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new OAuthTokenError('OAuth token endpoint returned a non-JSON response', {
      status: response.status,
    })
  }
  const parsed = tokenResponseSchema.safeParse(json)
  if (!parsed.success) {
    throw new OAuthTokenError('OAuth token endpoint returned an invalid token response', {
      status: response.status,
    })
  }
  return {
    accessToken: parsed.data.access_token,
    tokenType: parsed.data.token_type,
    expiresIn: parsed.data.expires_in,
  }
}

export function createOAuthTokenProvider(options: TokenProviderOptions): OAuthTokenProvider {
  const now = options.now ?? (() => Date.now())
  const refreshMarginMs = options.refreshMarginMs ?? 60_000
  let inflight: Promise<string> | undefined

  async function refresh(): Promise<string> {
    const credentials = await options.store.getCredentials()
    if (!credentials) {
      throw new OAuthTokenError(
        'Aikido OAuth credentials are not configured. Run `aikido auth login`.',
        {
          code: 'missing_credentials',
        },
      )
    }
    const token = await requestClientCredentialsToken(credentials, {
      tokenUrl: options.tokenUrl,
      fetchImpl: options.fetchImpl,
    })
    const cached: CachedToken = {
      accessToken: token.accessToken,
      tokenType: token.tokenType,
      expiresAt: now() + token.expiresIn * 1000,
    }
    await options.store.setCachedToken(cached)
    return token.accessToken
  }

  return {
    async getToken({ forceRefresh = false }: { forceRefresh?: boolean } = {}): Promise<string> {
      if (!forceRefresh) {
        const cached = await options.store.getCachedToken()
        if (cached && cached.expiresAt - refreshMarginMs > now()) return cached.accessToken
      }
      inflight ??= refresh().finally(() => {
        inflight = undefined
      })
      return inflight
    },

    async invalidate(): Promise<void> {
      await options.store.clearCachedToken()
    },
  }
}
