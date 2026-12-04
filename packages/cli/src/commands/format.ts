export function sanitizeTerminal(value: unknown): string {
  const text = String(value ?? '')
  let out = ''
  for (const char of text) {
    const code = char.charCodeAt(0)
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)) out += char
  }
  return out.replace(/[\t\r\n]+/g, ' ').trim()
}

export function printJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2))
}

export function printTable(headers: string[], rows: unknown[][]): void {
  const cleanRows = rows.map((row) => row.map(sanitizeTerminal))
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...cleanRows.map((row) => row[index]?.length ?? 0)),
  )
  const line = (cells: string[]): string =>
    cells
      .map((cell, index) => cell.padEnd(widths[index] ?? 0))
      .join('  ')
      .trimEnd()
  console.log(line(headers))
  console.log(line(widths.map((width) => '─'.repeat(width))))
  for (const row of cleanRows) console.log(line(row))
}

export function locationOf(issue: { file?: string; startLine?: number; endLine?: number }): string {
  if (!issue.file) return '-'
  if (!issue.startLine) return sanitizeTerminal(issue.file)
  const end = issue.endLine && issue.endLine !== issue.startLine ? `-${issue.endLine}` : ''
  return `${sanitizeTerminal(issue.file)}:${issue.startLine}${end}`
}
