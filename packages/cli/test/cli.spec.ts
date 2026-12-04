import { renderUsage } from 'citty'
import { describe, expect, it } from 'vitest'

import { mainCommand } from '../src/cli.ts'

describe('mainCommand', () => {
  it('renders usage with the aikido command name and description', async () => {
    const usage = await renderUsage(mainCommand)
    expect(usage).toContain('aikido')
    expect(usage).toContain('CLI and TUI for the Aikido Security REST API')
  })
})
