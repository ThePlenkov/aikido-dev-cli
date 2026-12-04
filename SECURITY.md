# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security vulnerability. Use GitHub's
private vulnerability reporting for `ThePlenkov/aikido-dev-cli` or contact the
repository owner directly.

## Credential handling

This CLI stores Aikido client credentials and OAuth tokens only under
`~/.config/aikido/` with owner-only file permissions. Secrets must never appear
in command-line arguments, logs, error messages, or test fixtures.
