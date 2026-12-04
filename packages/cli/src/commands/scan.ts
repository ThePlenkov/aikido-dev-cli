import type { ArgsDef, CommandDef } from 'citty'
import { defineCommand } from 'citty'

import { resolveRepoId, withClient } from './helpers.ts'

const scanArgs: ArgsDef = {
  repo: { type: 'string', description: 'Repository name or Aikido repository id', required: true },
  sast: { type: 'boolean', description: 'Include SAST scan', default: true },
  iac: { type: 'boolean', description: 'Include IaC scan', default: true },
  secrets: { type: 'boolean', description: 'Include secrets scan', default: true },
  'auth-provider': { type: 'string', description: 'Auth provider: public-api or session' },
}

export const scanTriggerCommand: CommandDef<typeof scanArgs> = defineCommand({
  meta: { name: 'trigger', description: 'Trigger a code repository scan' },
  args: scanArgs,
  async run({ args }) {
    await withClient(args, async (client) => {
      const repoId = await resolveRepoId(client, args.repo)
      if (!repoId) throw new Error('--repo is required')
      await client.scanRepository(repoId, {
        sast: args.sast !== false,
        iac: args.iac !== false,
        secrets: args.secrets !== false,
      })
      console.log(`Scan triggered for repository ${args.repo} (${repoId}).`)
    })
  },
})

export const scanCommand: CommandDef = defineCommand({
  meta: { name: 'scan', description: 'Aikido scan commands' },
  subCommands: { trigger: scanTriggerCommand },
})
