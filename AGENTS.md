# AGENTS.md — aikido-dev-cli

CLI + TUI for the Aikido Security REST API.

## Project layout

```text
packages/cli/
├── src/
│   ├── index.ts             # CLI entry point
│   ├── cli.ts               # Command definitions (citty)
│   ├── api/                 # Aikido REST API client, schemas, constants, errors
│   ├── auth/                # Credential store, OAuth client-credentials token cache
│   ├── commands/            # CLI command handlers
│   ├── state/               # Small client-side state helpers when needed
│   ├── tui/                 # Ink TUI app, screen registry, views, hooks
│   └── util/                # Shared pure utilities
├── test/                    # Vitest specs mirroring src/
├── package.json
├── tsconfig.json
├── tsdown.config.ts
├── vitest.config.ts
├── biome.json
└── .oxlintrc.json
```

## Tech stack

- Runtime: Node.js >= 26.14.0 (current LTS), native TypeScript execution
- Language: TypeScript 7.x, strict ESM, `.ts` import extensions
- Build: tsdown
- Test: vitest
- Lint: oxlint
- Format: biome
- Monorepo: Nx with `@nx-devkit/typescript`
- CLI framework: citty
- TUI: ink + React
- Validation: zod

## Commands

```bash
npm run typecheck       # tsc --noEmit through Nx
npm run lint            # oxlint through Nx
npm run format:check    # biome check through Nx
npm run test            # vitest through Nx
npm run build           # tsdown through Nx
npm run dev -- --help   # run the CLI from TypeScript source
```

Run the full local gate before pushing: typecheck, lint, format:check, test, build.

## TDD workflow

1. Write a failing test in `packages/cli/test/**/*.spec.ts` (or `.spec.tsx`).
2. Implement the minimum in `packages/cli/src/**/*`.
3. Run `npm run test` until green.
4. Run `npm run typecheck && npm run lint && npm run format:check && npm run build`.
5. Commit on a branch and open a PR. Never push feature work directly to `main`.

## Conventions

- Source files are `.ts` / `.tsx` only; no `.js`, `.mjs`, or `.cjs` source.
- Use `.ts` / `.tsx` extensions in relative imports.
- `"type": "module"` in every package.
- `erasableSyntaxOnly: true` — no enums, parameter properties, or namespaces.
- `verbatimModuleSyntax: true` — use `import type` for type-only imports.
- `isolatedDeclarations: true` — exported values need explicit types.
- Never hand-edit generated build output in `dist/`.
- Keep PRs small and independently green.

## Aikido API contract

The CLI has two authentication providers behind one interface. Command output
stays provider-neutral; the provider selection only changes how data is fetched.

### `public-api` provider

- OAuth token endpoint: `POST https://app.aikido.dev/api/oauth/token`.
- Public API base URL: `https://app.aikido.dev/api/public/v1` (regional base URLs
  may be configured through environment overrides).
- OAuth grant: `client_credentials` with HTTP Basic auth built from
  `client_id:client_secret` and a form or JSON body containing
  `grant_type=client_credentials`.
- API auth: `Authorization: Bearer <access_token>`.
- Public endpoint paths documented at <https://apidocs.aikido.dev/>:
  - `GET /open-issue-groups`
  - `GET /issues/groups/{issue_group_id}`
  - `GET /issues/{issue_id}`
  - `GET /issues/export`
  - `GET /issues/counts`
  - `PUT /issues/{issue_id}/ignore`
  - `PUT /issues/{issue_id}/snooze`
  - `PUT /issues/groups/{issue_group_id}/ignore`
  - `PUT /issues/groups/{issue_group_id}/snooze`
  - `GET /repositories/code`
  - `POST /repositories/code/{code_repo_id}/scan`
- Public findings endpoints can return HTTP 402 on workspaces whose plan does
  not include them. The client must surface that as a plan/capability error,
  not as an authentication failure.
- Endpoint paths and payload fields must be checked against
  <https://apidocs.aikido.dev/> before changing the public client.

### `session` provider

- The session provider uses the same internal UI API as the Aikido web app. It
  exists because public findings endpoints can be unavailable on lower plans.
- Auth is a browser session cookie stored in
  `~/.config/aikido/session-cookie.txt` with mode `0600`. The cookie expires;
  HTTP 401 means the user must import a fresh cookie from browser devtools.
- Never print, log, commit, or interpolate the cookie into errors.
- Empirically observed internal reads:
  - `GET https://app.aikido.dev/api/issues/listGroupedIssues?...`
  - `GET https://app.aikido.dev/api/issues/{group_id}/detailGroupedIssues?...`
- The exact query string is part of the internal client implementation. Treat
  it as unstable compared with the public API and cover the response mapping
  with fixture-based tests.
- OAuth Bearer tokens do not authenticate these internal endpoints; do not
  fall back to that incorrect combination.

## Credential safety

- OAuth client credentials live in `~/.config/aikido/credentials.json` as
  `{"client_id":"...","client_secret":"..."}` with mode `0600`.
- Browser session cookies live in `~/.config/aikido/session-cookie.txt` with
  mode `0600`.
- Cached OAuth tokens live under the same config directory with mode `0600`.
- The client secret, browser cookie, and access tokens must never be printed,
  logged, interpolated into errors, or passed as command-line arguments.
- Tests use mocked HTTP and in-memory filesystems; they must not require real
  Aikido credentials.

## Output and input safety

- Remote strings are sanitized before terminal rendering; terminal control
  sequences from API data must not reach the user's terminal.
- JSON output is exact machine-readable API-derived data on stdout. Human output
  is aligned tables or key-value text. Errors go to stderr.
- Secrets are never accepted as CLI flags. Interactive secret input must not echo.
