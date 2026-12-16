import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { parseSourceFile } from './session-indexer.ts'

test('indexes Pi compaction summaries and retained messages on the active branch', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'session-indexer-test-'))
  const file = path.join(directory, 'session.jsonl')
  try {
    const records = [
      { type: 'session', id: 'session', timestamp: '2026-01-01T00:00:00Z' },
      { type: 'message', id: 'old', parentId: null, timestamp: '2026-01-01T00:00:01Z', message: { role: 'user', content: 'old' } },
      { type: 'message', id: 'kept', parentId: 'old', timestamp: '2026-01-01T00:00:02Z', message: { role: 'user', content: 'kept' } },
      { type: 'message', id: 'other-branch', parentId: 'old', timestamp: '2026-01-01T00:00:03Z', message: { role: 'assistant', content: 'not retained' } },
      { type: 'message', id: 'reply', parentId: 'kept', timestamp: '2026-01-01T00:00:04Z', message: { role: 'assistant', content: 'retained' } },
      { type: 'compaction', id: 'compact', parentId: 'reply', timestamp: '2026-01-01T00:00:05Z', summary: 'condensed', firstKeptEntryId: 'kept', tokensBefore: 100, systemMessage: { content: 'system context' } },
      { type: 'compaction', id: 'incomplete', parentId: 'reply', timestamp: '2026-01-01T00:00:06Z', summary: 'another summary', firstKeptEntryId: 'missing' },
    ]
    await writeFile(file, records.map((record) => JSON.stringify(record)).join('\n'))
    const session = await parseSourceFile({ path: file, harness: 'pi', format: 'pi-jsonl' })
    assert.ok(session)
    assert.deepEqual(session.compactions, [
      {
        id: 'compact',
        timestamp: Date.parse('2026-01-01T00:00:05Z'),
        summary: 'condensed',
        firstKeptEntryId: 'kept',
        retainedMessageIds: ['kept', 'reply'],
        retainedEntries: [records[2], records[4]],
        tokensBefore: 100,
        systemMessage: 'system context',
      },
      {
        id: 'incomplete',
        timestamp: Date.parse('2026-01-01T00:00:06Z'),
        summary: 'another summary',
        firstKeptEntryId: 'missing',
        tokensBefore: undefined,
        systemMessage: undefined,
      },
    ])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
