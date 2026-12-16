import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { parseSourceFile } from '../server/session-indexer.ts'

const argument = process.argv.slice(2).find((value) => !value.startsWith('--'))
const format = process.argv.includes('--json') ? 'json' : 'text'

async function resolveSourceFile(argument?: string): Promise<string> {
  if (!argument) {
    throw new Error('Pass a Pi JSONL path or a session ID such as pi:<uuid>')
  }

  if (await fileExists(argument)) return path.resolve(argument)

  const id = argument.startsWith('pi:') ? argument.slice(3) : argument
  const root = path.join(os.homedir(), '.pi', 'agent', 'sessions')
  const matches = await findJsonlFiles(root, id)
  if (matches.length === 1) return matches[0]
  if (matches.length > 1) {
    throw new Error(`Session ID matched ${matches.length} files:\n${matches.join('\n')}`)
  }
  throw new Error(`No Pi session file found for "${argument}"`)
}

async function findJsonlFiles(directory: string, needle: string): Promise<string[]> {
  const matches: string[] = []

  async function walk(current: string, depth: number): Promise<void> {
    if (depth > 4) return
    let entries
    try {
      entries = await fs.readdir(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name)
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1)
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.jsonl') && entry.name.includes(needle)) {
        matches.push(fullPath)
      }
    }
  }

  await walk(directory, 0)
  return matches
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    return (await fs.stat(filePath)).isFile()
  } catch {
    return false
  }
}

function formatTimestamp(timestamp: number): string {
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : 'unknown'
}

const sourcePath = await resolveSourceFile(argument)
const session = await parseSourceFile({
  path: sourcePath,
  harness: 'pi',
  format: 'pi-jsonl',
  revision: 'local-render',
})

if (!session) {
  console.error(`Could not parse session: ${sourcePath}`)
  process.exitCode = 1
} else if (format === 'json') {
  console.log(JSON.stringify(session, null, 2))
} else {
  console.log(`Session: ${session.title || '(untitled)'}`)
  console.log(`ID: ${session.id}`)
  console.log(`Source: ${sourcePath}`)
  console.log(`Messages: ${session.messages.length}`)
  console.log(`Compactions: ${session.compactions?.length ?? 0}`)

  for (const [index, compaction] of (session.compactions ?? []).entries()) {
    console.log(`\n--- Compaction ${index + 1} / ${session.compactions?.length ?? 0} ---`)
    console.log(`ID: ${compaction.id}`)
    console.log(`Timestamp: ${formatTimestamp(compaction.timestamp)}`)
    if (compaction.tokensBefore !== undefined) {
      console.log(`Tokens before: ${compaction.tokensBefore}`)
    }
    if (compaction.firstKeptEntryId) {
      console.log(`First kept entry: ${compaction.firstKeptEntryId}`)
    }
    console.log(`Retained parsed messages: ${compaction.retainedMessageIds?.length ?? 0}`)
    console.log(`Retained raw entries: ${compaction.retainedEntries?.length ?? 0}`)
    console.log('\nSummary:')
    console.log(compaction.summary || '(no summary recorded)')
  }
}
