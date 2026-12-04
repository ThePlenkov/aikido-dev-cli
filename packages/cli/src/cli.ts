import type { CommandDef } from 'citty'
import { defineCommand } from 'citty'
import pkg from '../package.json' with { type: 'json' }

export const mainCommand: CommandDef = defineCommand({
  meta: {
    name: 'aikido',
    description: 'CLI and TUI for the Aikido Security REST API',
    version: pkg.version,
  },
  subCommands: {},
})
