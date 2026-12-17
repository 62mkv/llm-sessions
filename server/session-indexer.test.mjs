import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
import { parseSourceFile } from './session-indexer.ts'

test('refresh discovers new VS Code JSONL sessions and applies subsequent edits', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'session-indexer-refresh-test-'))
  try {
    const script = `
      import assert from 'node:assert/strict'
      import { mkdir, writeFile, appendFile } from 'node:fs/promises'
      import path from 'node:path'
      const { indexLocalSessions } = await import(${JSON.stringify(pathToFileURL(path.resolve('server', 'session-indexer.ts')).href)})
      const chatDir = path.join(process.env.APPDATA, 'Code', 'User', 'workspaceStorage', 'workspace', 'chatSessions')
      await mkdir(chatDir, { recursive: true })
      const initialScan = indexLocalSessions()
      const overlappingRefresh = indexLocalSessions(true)
      const [initial, refreshed] = await Promise.all([initialScan, overlappingRefresh])
      assert.equal(initial.sessions.length, 0)
      assert.notStrictEqual(initial, refreshed)
      const file = path.join(chatDir, 'new-session.jsonl')
      const operations = [
        { kind: 0, v: { sessionId: 'new-session', creationDate: 100, requests: [] } },
        { kind: 2, k: ['requests'], v: [{ requestId: 'r1', timestamp: 200, message: { text: 'Hello' }, response: [] }] },
        { kind: 2, k: ['requests', 0, 'response'], v: [{ value: 'First response' }] },
        { kind: 1, k: ['customTitle'], v: 'New title' },
      ]
      await writeFile(file, operations.map(JSON.stringify).join('\\n') + '\\n')
      const first = await indexLocalSessions(true)
      assert.equal(first.sessions.length, 1)
      assert.equal(first.sessions[0].title, 'New title')
      assert.deepEqual(first.sessions[0].messages.map(message => message.content), ['Hello', 'First response'])
      await appendFile(file, JSON.stringify({ kind: 2, k: ['requests', 0, 'response'], v: [{ value: 'More' }] }) + '\\n')
      const second = await indexLocalSessions(true)
      assert.equal(second.sessions[0].messages[1].content, 'First response\\n\\nMore')
      await writeFile(path.join(chatDir, 'legacy.json'), JSON.stringify({
        sessionId: 'legacy',
        requests: [{ message: { text: 'Legacy message' } }],
      }))
      const third = await indexLocalSessions(true)
      assert.deepEqual(new Set(third.sessions.map(session => session.id)), new Set(['github-copilot:new-session', 'github-copilot:legacy']))
    `
    await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], {
      env: {
        ...process.env,
        HOME: directory,
        USERPROFILE: directory,
        APPDATA: path.join(directory, 'roaming'),
        LOCALAPPDATA: path.join(directory, 'local'),
      },
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('rejects invalid VS Code JSONL operations', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'session-indexer-test-'))
  const file = path.join(directory, 'session.jsonl')
  try {
    await writeFile(file, [
      JSON.stringify({ kind: 0, v: { requests: [] } }),
      JSON.stringify({ kind: 2, k: ['missing'], v: [] }),
    ].join('\n'))
    await assert.rejects(parseSourceFile({ path: file, harness: 'github-copilot', format: 'vscode-json' }))
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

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
