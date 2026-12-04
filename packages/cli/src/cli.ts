import type { CommandDef } from 'citty'
import { defineCommand } from 'citty'
import pkg from '../package.json' with { type: 'json' }

import { loginCommand, logoutCommand, statusCommand } from './commands/auth.ts'
import { issuesCommand } from './commands/issues.ts'
import { reposCommand } from './commands/repos.ts'
import { scanCommand } from './commands/scan.ts'

export const mainCommand: CommandDef = defineCommand({
  meta: {
    name: 'aikido',
    description: 'CLI and TUI for the Aikido Security REST API',
    version: pkg.version,
  },
  subCommands: {
    issues: issuesCommand,
    repos: reposCommand,
    scan: scanCommand,
    auth: defineCommand({
      meta: { name: 'auth', description: 'Authentication commands' },
      subCommands: { login: loginCommand, logout: logoutCommand, status: statusCommand },
    }),
  },
})
