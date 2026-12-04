#!/usr/bin/env node

import { runMain, showUsage } from 'citty'

import { mainCommand } from './cli.ts'

const PARENT_COMMANDS = new Set(['auth', 'issues', 'repos', 'scan'])

const args = process.argv.slice(2)

if (args.length === 0) {
  showUsage(mainCommand)
} else if (
  PARENT_COMMANDS.has(args[0]!) &&
  (args.length < 2 || args[1] === '--help' || args[1] === '-h')
) {
  const sub = (mainCommand.subCommands as Record<string, Parameters<typeof showUsage>[0]>)[args[0]!]
  if (sub) await showUsage(sub)
  else await runMain(mainCommand)
} else {
  await runMain(mainCommand)
}
