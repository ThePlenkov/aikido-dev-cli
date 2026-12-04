import type { ArgsDef, CommandDef } from 'citty'
import { defineCommand } from 'citty'

import { printJson, printTable } from './format.ts'
import { withClient } from './helpers.ts'

const reposArgs: ArgsDef = {
  json: { type: 'boolean', description: 'Print machine-readable JSON', default: false },
  'auth-provider': { type: 'string', description: 'Auth provider: public-api or session' },
}

export const reposListCommand: CommandDef<typeof reposArgs> = defineCommand({
  meta: { name: 'list', description: 'List Aikido code repositories' },
  args: reposArgs,
  async run({ args }) {
    await withClient(args, async (client) => {
      const repos = await client.listRepositories()
      if (args.json) printJson(repos)
      else
        printTable(
          ['id', 'name', 'provider', 'branch', 'url'],
          repos.map((repo) => [
            repo.id,
            repo.name,
            repo.provider ?? '-',
            repo.branch ?? '-',
            repo.url ?? '-',
          ]),
        )
    })
  },
})

export const reposCommand: CommandDef = defineCommand({
  meta: { name: 'repos', description: 'Aikido repository commands' },
  subCommands: { list: reposListCommand },
})
