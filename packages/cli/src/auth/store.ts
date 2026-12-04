import { randomBytes } from 'node:crypto'
import * as fs from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { z } from 'zod'

export interface AikidoCredentials {
  clientId: string
  clientSecret: string
}

export interface CachedToken {
  accessToken: string
  tokenType: string
  expiresAt: number
}

export interface AuthStore {
  getCredentials(): Promise<AikidoCredentials | undefined>
  setCredentials(credentials: AikidoCredentials): Promise<void>
  clearCredentials(): Promise<void>
  getSessionCookie(): Promise<string | undefined>
  setSessionCookie(cookie: string): Promise<void>
  clearSessionCookie(): Promise<void>
  getCachedToken(): Promise<CachedToken | undefined>
  setCachedToken(token: CachedToken): Promise<void>
  clearCachedToken(): Promise<void>
  clearAll(): Promise<void>
}

const credentialsSchema = z.object({
  client_id: z.string().min(1),
  client_secret: z.string().min(1),
})

const cachedTokenSchema = z.object({
  accessToken: z.string().min(1),
  tokenType: z.string().min(1),
  expiresAt: z.number().int().nonnegative(),
})

export const DEFAULT_CONFIG_DIR: string = join(homedir(), '.config', 'aikido')

function credentialsPath(dir: string): string {
  return join(dir, 'credentials.json')
}

function sessionCookiePath(dir: string): string {
  return join(dir, 'session-cookie.txt')
}

function tokenCachePath(dir: string): string {
  return join(dir, 'token-cache.json')
}

async function readFileIfPresent(path: string): Promise<string | undefined> {
  try {
    return await fs.readFile(path, 'utf8')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw err
  }
}

async function removeIfPresent(path: string): Promise<void> {
  try {
    await fs.unlink(path)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
  }
}

async function writeSecretFile(dir: string, path: string, contents: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true, mode: 0o700 })
  const temporary = join(dir, `.${path.split('/').pop()}.${randomBytes(8).toString('hex')}.tmp`)
  try {
    await fs.writeFile(temporary, contents, { mode: 0o600 })
    await fs.rename(temporary, path)
  } catch (err) {
    await removeIfPresent(temporary)
    throw err
  }
}

function invalid(message: string): Error {
  return new Error(`${message}; fix or remove the file and run the auth command again`)
}

export function createAuthStore(configDir?: string): AuthStore {
  const dir: string = configDir ?? DEFAULT_CONFIG_DIR
  const credentialsFile = credentialsPath(dir)
  const sessionCookieFile = sessionCookiePath(dir)
  const tokenCacheFile = tokenCachePath(dir)

  return {
    async getCredentials(): Promise<AikidoCredentials | undefined> {
      const raw = await readFileIfPresent(credentialsFile)
      if (raw === undefined) return undefined
      let json: unknown
      try {
        json = JSON.parse(raw)
      } catch {
        throw invalid(`Invalid credentials in ${credentialsFile}: not JSON`)
      }
      const parsed = credentialsSchema.safeParse(json)
      if (!parsed.success) throw invalid(`Invalid credentials in ${credentialsFile}`)
      return { clientId: parsed.data.client_id, clientSecret: parsed.data.client_secret }
    },

    async setCredentials(credentials: AikidoCredentials): Promise<void> {
      const payload = {
        client_id: credentials.clientId,
        client_secret: credentials.clientSecret,
      }
      await writeSecretFile(dir, credentialsFile, `${JSON.stringify(payload, null, 2)}\n`)
    },

    async clearCredentials(): Promise<void> {
      await removeIfPresent(credentialsFile)
      await removeIfPresent(tokenCacheFile)
    },

    async getSessionCookie(): Promise<string | undefined> {
      const raw = await readFileIfPresent(sessionCookieFile)
      if (raw === undefined) return undefined
      const cookie = raw.trim()
      return cookie.length > 0 ? cookie : undefined
    },

    async setSessionCookie(cookie: string): Promise<void> {
      const trimmed = cookie.trim()
      if (trimmed.length === 0) throw new Error('Session cookie is empty')
      if (/[\r\n]/.test(trimmed)) throw new Error('Session cookie must be a single line')
      await writeSecretFile(dir, sessionCookieFile, trimmed)
    },

    async clearSessionCookie(): Promise<void> {
      await removeIfPresent(sessionCookieFile)
    },

    async getCachedToken(): Promise<CachedToken | undefined> {
      const raw = await readFileIfPresent(tokenCacheFile)
      if (raw === undefined) return undefined
      try {
        return cachedTokenSchema.parse(JSON.parse(raw))
      } catch {
        return undefined
      }
    },

    async setCachedToken(token: CachedToken): Promise<void> {
      await writeSecretFile(dir, tokenCacheFile, `${JSON.stringify(token, null, 2)}\n`)
    },

    async clearCachedToken(): Promise<void> {
      await removeIfPresent(tokenCacheFile)
    },

    async clearAll(): Promise<void> {
      await removeIfPresent(credentialsFile)
      await removeIfPresent(sessionCookieFile)
      await removeIfPresent(tokenCacheFile)
    },
  }
}
