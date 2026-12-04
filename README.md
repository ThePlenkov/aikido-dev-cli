# aikido-dev-cli

CLI and TUI for the [Aikido Security](https://www.aikido.dev/) REST API.

The product focus is fast triage of open findings: list issues for a repository,
inspect details, and ignore or snooze findings with a reason from the terminal.

## Development

```bash
npm ci
npm run typecheck
npm run lint
npm run format:check
npm run test
npm run build
```

See [AGENTS.md](./AGENTS.md) for architecture and workflow rules.
