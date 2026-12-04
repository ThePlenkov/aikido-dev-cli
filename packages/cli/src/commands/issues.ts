import type { ArgsDef, CommandDef } from 'citty'
import { defineCommand } from 'citty'

import { locationOf, printJson, printTable } from './format.ts'
import { parseUntil, requiredId, resolveRepoId, withClient } from './helpers.ts'

const listArgs: ArgsDef = {
  repo: { type: 'string', description: 'Repository name or Aikido repository id' },
  json: { type: 'boolean', description: 'Print machine-readable JSON', default: false },
  groups: {
    type: 'boolean',
    description: 'List issue groups instead of flattened issue instances',
    default: false,
  },
  'auth-provider': { type: 'string', description: 'Auth provider: public-api or session' },
}

const mutationArgs: ArgsDef = {
  id: { type: 'positional', description: 'Issue or issue-group id', required: true },
  reason: { type: 'string', description: 'Triage reason' },
  group: { type: 'boolean', description: 'Apply to the issue group', default: false },
  'auth-provider': { type: 'string', description: 'Auth provider: public-api or session' },
}

const snoozeArgs: ArgsDef = {
  id: { type: 'positional', description: 'Issue or issue-group id', required: true },
  until: {
    type: 'string',
    description: 'Snooze until unix seconds or ISO timestamp',
    required: true,
  },
  reason: { type: 'string', description: 'Triage reason' },
  group: { type: 'boolean', description: 'Apply to the issue group', default: false },
  'auth-provider': { type: 'string', description: 'Auth provider: public-api or session' },
}

export const issuesListCommand: CommandDef<typeof listArgs> = defineCommand({
  meta: { name: 'list', description: 'List Aikido findings' },
  args: listArgs,
  async run({ args }) {
    await withClient(args, async (client) => {
      const repoId = await resolveRepoId(client, args.repo)
      if (args.groups) {
        const page = await client.listIssueGroups({ repoId, perPage: 100 })
        if (args.json) printJson(page.items)
        else
          printTable(
            ['severity', 'score', 'type', 'status', 'title', 'id'],
            page.items.map((group) => [
              group.severity,
              group.severityScore ?? '-',
              group.type,
              group.status,
              group.title,
              group.id,
            ]),
          )
        return
      }
      const issues = await client.listIssues({ repoId })
      if (args.json) printJson(issues)
      else
        printTable(
          ['severity', 'type', 'title', 'location', 'repo', 'id'],
          issues.map((issue) => [
            issue.severity,
            issue.type,
            issue.title ?? '-',
            locationOf(issue),
            issue.repoName ?? '-',
            issue.id,
          ]),
        )
    })
  },
})

export const issueIgnoreCommand: CommandDef<typeof mutationArgs> = defineCommand({
  meta: { name: 'ignore', description: 'Ignore an issue or issue group' },
  args: mutationArgs,
  async run({ args }) {
    const id = requiredId(args.id)
    await withClient(args, async (client) => {
      if (args.group) await client.ignoreIssueGroup(id, args.reason)
      else await client.ignoreIssue(id, args.reason)
      console.log(`${args.group ? 'Issue group' : 'Issue'} ${id} ignored.`)
    })
  },
})

export const issueSnoozeCommand: CommandDef<typeof snoozeArgs> = defineCommand({
  meta: { name: 'snooze', description: 'Snooze an issue or issue group' },
  args: snoozeArgs,
  async run({ args }) {
    const id = requiredId(args.id)
    const until = parseUntil(args.until)
    await withClient(args, async (client) => {
      if (args.group) await client.snoozeIssueGroup(id, until, args.reason)
      else await client.snoozeIssue(id, until, args.reason)
      console.log(
        `${args.group ? 'Issue group' : 'Issue'} ${id} snoozed until ${new Date(until * 1000).toISOString()}.`,
      )
    })
  },
})

export const issuesCommand: CommandDef = defineCommand({
  meta: { name: 'issues', description: 'Inspect and triage Aikido findings' },
  subCommands: { list: issuesListCommand, ignore: issueIgnoreCommand, snooze: issueSnoozeCommand },
})
