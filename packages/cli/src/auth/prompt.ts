import { createInterface } from 'node:readline/promises'

export async function promptText(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return (await rl.question(question)).trim()
  } finally {
    rl.close()
  }
}

/** Prompt for a secret without echoing typed characters. */
export async function promptSecret(question: string): Promise<string> {
  const output = process.stdout
  const rl = createInterface({ input: process.stdin, output, terminal: true })
  const mutable = rl as unknown as { _writeToOutput?: (chunk: string) => void }
  const original = mutable._writeToOutput
  mutable._writeToOutput = (chunk: string): void => {
    if (chunk.includes(question)) output.write(chunk)
  }
  try {
    return (await rl.question(question)).trim()
  } finally {
    mutable._writeToOutput = original
    rl.close()
  }
}
