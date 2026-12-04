import type { CommandDef } from 'citty'
import { defineCommand } from 'citty'

import { promptSecret, promptText } from '../auth/prompt.ts'
import type { AuthProviderId } from '../auth/provider.ts'
import { createAuthStore } from '../auth/store.ts'

function providerOf(value: unknown): AuthProviderId | undefined {
  if (value === undefined) return undefined
  if (value === 'public-api' || value === 'session') return value
  throw new Error('--provider must be one of: public-api, session')
}

const loginArgs: {
  readonly provider: {
    readonly type: 'string'
    readonly description: 'Auth provider: public-api or session'
    readonly default: 'public-api'
  }
} = {
  provider: {
    type: 'string',
    description: 'Auth provider: public-api or session',
    default: 'public-api',
  },
}

export const loginCommand: CommandDef<typeof loginArgs> = defineCommand({
  meta: { name: 'login', description: 'Configure Aikido authentication interactively' },
  args: loginArgs,
  async run({ args }) {
    const provider = providerOf(args.provider) ?? 'public-api'
    const store = createAuthStore()
    if (provider === 'session') {
      console.log('Export the Cookie header from an authenticated app.aikido.dev browser request.')
      console.log('Paste it below. It will not echo and will be stored with mode 0600.')
      const cookie = await promptSecret('Browser cookie: ')
      await store.setSessionCookie(cookie)
      console.log('Aikido browser session stored in ~/.config/aikido/session-cookie.txt')
      return
    }

    const clientId = await promptText('Client ID: ')
    const clientSecret = await promptSecret('Client secret: ')
    await store.setCredentials({ clientId, clientSecret })
    console.log('Aikido public API credentials stored in ~/.config/aikido/credentials.json')
  },
})

export const statusCommand: CommandDef = defineCommand({
  meta: { name: 'status', description: 'Show configured Aikido auth providers' },
  async run() {
    const store = createAuthStore()
    const [credentials, sessionCookie, cachedToken] = await Promise.all([
      store.getCredentials(),
      store.getSessionCookie(),
      store.getCachedToken(),
    ])
    console.log(`public-api: ${credentials ? 'configured' : 'not configured'}`)
    console.log(`session: ${sessionCookie ? 'configured' : 'not configured'}`)
    if (cachedToken) {
      const expires = new Date(cachedToken.expiresAt).toISOString()
      console.log(`oauth token cache: present (expires ${expires})`)
    } else {
      console.log('oauth token cache: absent')
    }
    if (!credentials && !sessionCookie) {
      console.log('Run `aikido auth login` or `aikido auth login --provider session`.')
    }
  },
})

const logoutArgs: {
  readonly provider: {
    readonly type: 'string'
    readonly description: 'Auth provider to clear: public-api or session'
  }
} = {
  provider: { type: 'string', description: 'Auth provider to clear: public-api or session' },
}

export const logoutCommand: CommandDef<typeof logoutArgs> = defineCommand({
  meta: { name: 'logout', description: 'Remove stored Aikido authentication' },
  args: logoutArgs,
  async run({ args }) {
    const provider = providerOf(args.provider)
    const store = createAuthStore()
    if (provider === 'public-api') {
      await store.clearCredentials()
      console.log('Removed public API credentials and cached OAuth token.')
      return
    }
    if (provider === 'session') {
      await store.clearSessionCookie()
      console.log('Removed browser session cookie.')
      return
    }
    await store.clearAll()
    console.log('Removed all Aikido authentication state.')
  },
})
