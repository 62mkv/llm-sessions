import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
import { parseSourceFile } from './session-indexer.ts'

test('uses the latest nonempty Claude Code AI title and falls back to the first user message', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'session-indexer-claude-title-test-'))
  const file = path.join(directory, 'session.jsonl')
  try {
    const message = {
      type: 'user', sessionId: 'session', timestamp: '2026-01-01T00:00:00Z',
      uuid: 'message', message: { role: 'user', content: 'First user message' },
    }
    const source = { path: file, harness: 'claude-code', format: 'claude-jsonl' }
    await writeFile(file, [message, { type: 'ai-title', aiTitle: '  ', sessionId: 'session' }].map(JSON.stringify).join('\n'))
    assert.equal((await parseSourceFile(source)).title, 'First user message')

    const records = [
      { type: 'ai-title', aiTitle: 'Old title', sessionId: 'session' },
      message,
      { type: 'ai-title', aiTitle: 'Hair pigmentation polygenic scores and phenotypic assays', sessionId: 'session' },
      { type: 'ai-title', aiTitle: 'Ignored sidechain', sessionId: 'session', isSidechain: true },
      { type: 'ai-title', aiTitle: null, sessionId: 'session' },
    ]
    await writeFile(file, records.map(JSON.stringify).join('\n'))
    const session = await parseSourceFile(source)
    assert.equal(session.title, 'Hair pigmentation polygenic scores and phenotypic assays')
    assert.equal(session.id, 'claude-code:session')
    assert.deepEqual(session.messages.map((item) => item.content), ['First user message'])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('indexes Claude Code cached input tokens without double-counting streamed records', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'session-indexer-claude-usage-test-'))
  const file = path.join(directory, 'session.jsonl')
  try {
    const usage = {
      input_tokens: 16,
      output_tokens: 4922,
      cache_creation_input_tokens: 40629,
      cache_read_input_tokens: 474558,
    }
    const records = [
      {
        type: 'assistant',
        sessionId: 'usage',
        requestId: 'request',
        timestamp: '2026-01-01T00:00:00Z',
        message: { id: 'message', role: 'assistant', model: 'claude', content: [{ type: 'text', text: 'hello' }], usage },
      },
      {
        type: 'assistant',
        sessionId: 'usage',
        requestId: 'request',
        timestamp: '2026-01-01T00:00:01Z',
        message: { id: 'message', role: 'assistant', model: 'claude', content: [{ type: 'text', text: 'hello' }], usage },
      },
    ]
    await writeFile(file, records.map(JSON.stringify).join('\n'))

    const session = await parseSourceFile({ path: file, harness: 'claude-code', format: 'claude-jsonl' })
    assert.deepEqual(session.messages[0].tokens, {
      input: 16,
      output: 4922,
      cacheRead: 474558,
      cacheWrite: 40629,
    })
    assert.equal(session.messages.length, 1)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('indexes Claude file changes from successful tool results', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'session-indexer-claude-file-test-'))
  const file = path.join(directory, 'session.jsonl')
  try {
    const calls = [
      { type: 'tool_use', id: 'edit', name: 'Edit', input: { file_path: 'edited.txt', old_string: 'old', new_string: 'new' } },
      { type: 'tool_use', id: 'create', name: 'Write', input: { file_path: 'new.txt', content: 'first\nsecond\n' } },
      { type: 'tool_use', id: 'update', name: 'Write', input: { file_path: 'existing.txt', content: 'new' } },
      { type: 'tool_use', id: 'unknown', name: 'Write', input: { file_path: 'unknown.txt', content: '' } },
      { type: 'tool_use', id: 'failed', name: 'Edit', input: { file_path: 'failed.txt' } },
      { type: 'tool_use', id: 'modified', name: 'Write', input: { file_path: 'modified.txt', content: 'wrong' } },
      { type: 'tool_use', id: 'shell', name: 'Bash', input: { command: 'exit 3' } },
    ]
    const result = (id, toolUseResult, isError = false) => ({
      type: 'user',
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'done', is_error: isError }] },
      toolUseResult,
    })
    const records = [
      { type: 'assistant', sessionId: 'files', message: { id: 'm', role: 'assistant', content: calls } },
      result('edit', { structuredPatch: [{ lines: [' context', '-old', '+new', '+extra', '\\ No newline at end of file'] }] }),
      result('create', { type: 'create', content: 'first\nsecond\n', structuredPatch: [] }),
      result('update', { type: 'update', structuredPatch: [{ lines: ['-old', '+new'] }] }),
      result('unknown', undefined),
      result('failed', { structuredPatch: [{ lines: ['+ignored'] }] }, true),
      result('modified', { type: 'create', userModified: true }),
      { type: 'user', message: { role: 'user', content: [
        { type: 'tool_result', tool_use_id: 'shell', content: 'Exit code 3\nerror', is_error: true },
      ] } },
    ]
    await writeFile(file, records.map(JSON.stringify).join('\n'))
    const session = await parseSourceFile({ path: file, harness: 'claude-code', format: 'claude-jsonl' })
    const indexed = session.messages[0].toolCalls
    assert.deepEqual(indexed[0].fileChange, { action: 'updated', added: 2, removed: 1 })
    assert.deepEqual(indexed[1].fileChange, { action: 'created', added: 2, removed: 0 })
    assert.deepEqual(indexed[2].fileChange, { action: 'updated', added: 1, removed: 1 })
    assert.deepEqual(indexed[3].fileChange, { action: undefined })
    assert.equal(indexed[4].fileChange, undefined)
    assert.equal(indexed[4].isError, true)
    assert.deepEqual(indexed[5].fileChange, { action: 'created' })
    assert.equal(indexed[6].exitCode, 3)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('does not index Claude Code subagent transcripts as separate sessions', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'session-indexer-claude-subagent-test-'))
  try {
    const script = `
      import assert from 'node:assert/strict'
      import { mkdir, writeFile } from 'node:fs/promises'
      import path from 'node:path'
      const { indexLocalSessions } = await import(${JSON.stringify(pathToFileURL(path.resolve('server', 'session-indexer.ts')).href)})
      const project = path.join(process.env.USERPROFILE, '.claude', 'projects', 'project')
      const subagents = path.join(project, 'parent', 'subagents')
      await mkdir(subagents, { recursive: true })
      const message = (text, isSidechain = false) => ({
        type: 'user', sessionId: 'parent', isSidechain, cwd: 'project',
        message: { role: 'user', content: text },
      })
      await writeFile(path.join(project, 'parent.jsonl'), JSON.stringify(message('Main session')))
      await writeFile(path.join(subagents, 'agent-one.jsonl'), [
        message('Copied context'), message('Subagent message', true),
      ].map(JSON.stringify).join('\\n'))
      const result = await indexLocalSessions(true)
      assert.equal(result.failedFiles, 0)
      assert.deepEqual(result.sessions.map(session => session.id), ['claude-code:parent'])
      assert.equal(result.sessions[0].title, 'Main session')
      assert.equal(result.sessions[0].metadata.cwd, 'project')
    `
    await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], {
      env: {
        ...process.env,
        HOME: directory,
        USERPROFILE: directory,
        APPDATA: path.join(directory, 'roaming'),
        LOCALAPPDATA: path.join(directory, 'local'),
        XDG_DATA_HOME: path.join(directory, 'xdg'),
      },
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('indexes Claude Desktop transcripts without their audit logs', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'session-indexer-claude-test-'))
  try {
    const script = `
      import assert from 'node:assert/strict'
      import { mkdir, writeFile } from 'node:fs/promises'
      import path from 'node:path'
      const { indexLocalSessions } = await import(${JSON.stringify(pathToFileURL(path.resolve('server', 'session-indexer.ts')).href)})
      const root = path.join(process.env.LOCALAPPDATA, 'Claude-Data', 'profile', 'local-agent-mode-sessions')
      const write = async (relative, records) => {
        const file = path.join(root, ...relative)
        await mkdir(path.dirname(file), { recursive: true })
        await writeFile(file, records.map(JSON.stringify).join('\\n'))
      }
      const message = (id, text) => ({
        type: 'user', sessionId: id, timestamp: '2026-01-01T00:00:00Z',
        uuid: id + '-message', message: { role: 'user', content: text },
      })
      await write(['local-one', '.claude', 'projects', 'project', 'one.jsonl'], [message('one', 'First')])
      await write(['local-one', '.claude', 'projects', 'project', 'one', 'subagents', 'agent.jsonl'], [message('one', 'Copied context')])
      await write(['local-one', 'audit.jsonl'], [message('one', 'First'), message('extra', 'Audit only')])
      await write(['local-two', '.claude', 'projects', 'project', 'two.jsonl'], [message('two', 'Second')])
      await write(['local-two', 'audit.jsonl'], [message('two', 'Second')])
      await write(['local-three', 'audit.jsonl'], [message('three', 'Audit only')])
      const result = await indexLocalSessions(true)
      const sessions = result.sessions.filter(session => session.harness === 'claude-desktop')
      assert.deepEqual(new Set(sessions.map(session => session.id)), new Set(['claude-desktop:one', 'claude-desktop:two']))
      assert.equal(sessions.length, 2)
      assert.ok(sessions.every(session => session.messages.length === 1))
      assert.equal(result.failedFiles, 0)
    `
    await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], {
      env: {
        ...process.env,
        HOME: directory,
        USERPROFILE: directory,
        APPDATA: path.join(directory, 'roaming'),
        LOCALAPPDATA: path.join(directory, 'local'),
        XDG_DATA_HOME: path.join(directory, 'xdg'),
      },
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('groups Claude Desktop sessions by selected folders and refreshes changed metadata', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'session-indexer-desktop-project-test-'))
  try {
    const script = `
      import assert from 'node:assert/strict'
      import { mkdir, writeFile } from 'node:fs/promises'
      import path from 'node:path'
      const { indexLocalSessions } = await import(${JSON.stringify(pathToFileURL(path.resolve('server', 'session-indexer.ts')).href)})
      const root = path.join(process.env.LOCALAPPDATA, 'Claude-Data', 'profile', 'local-agent-mode-sessions', 'org', 'user')
      const folderA = path.join(process.env.USERPROFILE, 'project-a')
      const folderB = path.join(process.env.USERPROFILE, 'project-b')
      const writeSession = async (name, cwd, folders) => {
        const sessionDir = path.join(root, 'local_' + name)
        const projectDir = path.join(sessionDir, '.claude', 'projects', 'project')
        await mkdir(projectDir, { recursive: true })
        await writeFile(path.join(projectDir, name + '.jsonl'), JSON.stringify({
          type: 'user', sessionId: name, cwd: cwd || path.join(sessionDir, 'outputs'),
          message: { role: 'user', content: name },
        }))
        if (folders !== undefined) {
          await writeFile(sessionDir + '.json', JSON.stringify({ cliSessionId: name, userSelectedFolders: folders }))
        }
      }
      await writeSession('multiple', '', [folderA, folderB])
      await writeSession('empty', '', [])
      await writeSession('missing', '', undefined)
      await writeSession('actual', folderA, undefined)
      await writeSession('unselected', folderA, [])
      const first = await indexLocalSessions(true)
      assert.equal(first.failedFiles, 0)
      const byId = Object.fromEntries(first.sessions.map(session => [session.id, session]))
      assert.deepEqual(byId['claude-desktop:multiple'].metadata.projectPaths, [folderA, folderB])
      assert.match(byId['claude-desktop:multiple'].metadata.cwd, /outputs$/)
      assert.deepEqual(byId['claude-desktop:empty'].metadata.projectPaths, ['Claude Desktop'])
      assert.deepEqual(byId['claude-desktop:missing'].metadata.projectPaths, ['Claude Desktop'])
      assert.deepEqual(byId['claude-desktop:actual'].metadata.projectPaths, [folderA])
      assert.deepEqual(byId['claude-desktop:unselected'].metadata.projectPaths, ['Claude Desktop'])
      await writeFile(path.join(root, 'local_multiple.json'), JSON.stringify({
        cliSessionId: 'multiple', userSelectedFolders: [folderB],
      }))
      const second = await indexLocalSessions(true)
      assert.deepEqual(second.sessions.find(session => session.id === 'claude-desktop:multiple').metadata.projectPaths, [folderB])
      await writeFile(path.join(root, 'local_multiple.json'), JSON.stringify({ cliSessionId: 'wrong', userSelectedFolders: [folderA] }))
      const invalid = await indexLocalSessions(true)
      assert.equal(invalid.failedFiles, 1)
      assert.ok(!invalid.sessions.some(session => session.id === 'claude-desktop:multiple'))
    `
    await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], {
      env: {
        ...process.env,
        HOME: directory,
        USERPROFILE: directory,
        APPDATA: path.join(directory, 'roaming'),
        LOCALAPPDATA: path.join(directory, 'local'),
        XDG_DATA_HOME: path.join(directory, 'xdg'),
      },
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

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

test('indexes OpenCode legacy JSON storage', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'session-indexer-test-'))
  try {
    const storage = path.join(directory, 'storage')
    const write = async (relative, data) => {
      const file = path.join(storage, ...relative)
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, JSON.stringify(data))
      return file
    }
    const sessionFile = await write(['session', 'proj', 'ses_1.json'], {
      id: 'ses_1', directory: '/work/app', title: 'Fix bug', time: { created: 1000, updated: 3000 },
    })
    await write(['message', 'ses_1', 'msg_1.json'], { id: 'msg_1', role: 'user', time: { created: 1000 } })
    await write(['part', 'msg_1', 'prt_1.json'], { type: 'text', text: 'Hello' })
    await write(['message', 'ses_1', 'msg_2.json'], {
      id: 'msg_2', role: 'assistant', modelID: 'gpt', time: { created: 2000 }, tokens: { input: 5, output: 7, reasoning: 2 },
    })
    await write(['part', 'msg_2', 'prt_2.json'], { type: 'text', text: 'Hi' })
    await write(['part', 'msg_2', 'prt_3.json'], {
      type: 'tool', callID: 'c1', tool: 'bash', state: { status: 'completed', input: { command: 'ls' }, output: 'a.txt' },
    })
    const session = await parseSourceFile({ path: sessionFile, harness: 'opencode', format: 'opencode-json' })
    assert.ok(session)
    assert.equal(session.id, 'opencode:ses_1')
    assert.equal(session.title, 'Fix bug')
    assert.equal(session.metadata.model, 'gpt')
    assert.deepEqual(session.messages.map((m) => m.content), ['Hello', 'Hi'])
    assert.equal(session.messages[1].toolCalls[0].result, 'a.txt')
    assert.deepEqual(session.messages[1].tokens, { input: 5, output: 7, reasoning: 2 })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('indexes Copilot usage including recorded reasoning tokens without inventing missing counts', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'session-indexer-usage-test-'))
  const file = path.join(directory, 'events.jsonl')
  try {
    const records = [
      { type: 'session.start', data: { sessionId: 'usage' } },
      { type: 'assistant.message', data: { messageId: 'a', content: 'hello' } },
      { type: 'session.usage_record', data: { usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 30, reasoningTokens: 5 } } },
      { type: 'session.usage_record', data: { usage: { inputTokens: 10, outputTokens: 2, reasoningTokens: 0 } } },
    ]
    await writeFile(file, records.map(JSON.stringify).join('\n'))
    let session = await parseSourceFile({ path: file, harness: 'github-copilot', format: 'copilot-jsonl' })
    assert.deepEqual(session.messages[0].tokens, { input: 80, output: 22, reasoning: 5 })
    records.splice(2, 2, { type: 'session.usage_record', data: { usage: { reasoningTokens: 3 } } })
    await writeFile(file, records.map(JSON.stringify).join('\n'))
    session = await parseSourceFile({ path: file, harness: 'github-copilot', format: 'copilot-jsonl' })
    assert.deepEqual(session.messages[0].tokens, { input: undefined, output: undefined, reasoning: 3 })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('indexes recorded Copilot tool result tokens and shell exit codes', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'session-indexer-tool-metrics-test-'))
  const file = path.join(directory, 'events.jsonl')
  try {
    const records = [
      { type: 'session.start', data: { sessionId: 'tools' } },
      { type: 'assistant.message', data: { messageId: 'a', toolRequests: [
        { toolCallId: 'shell', name: 'powershell', arguments: { command: 'test' } },
        { toolCallId: 'other', name: 'view', arguments: { path: 'file.txt' } },
      ] } },
      { type: 'tool.execution_complete', data: {
        toolCallId: 'shell', success: false, result: { content: 'error' },
        shellExecution: { exitCode: 2 }, toolTelemetry: { metrics: { result_token_count: 12 } },
      } },
      { type: 'tool.execution_complete', data: {
        toolCallId: 'other', success: true, result: { content: 'ok' },
        toolTelemetry: { metrics: { result_token_count: -1 } },
      } },
    ]
    await writeFile(file, records.map(JSON.stringify).join('\n'))
    const session = await parseSourceFile({ path: file, harness: 'github-copilot', format: 'copilot-jsonl' })
    const [shell, other] = session.messages[0].toolCalls
    assert.equal(shell.exitCode, 2)
    assert.equal(shell.resultTokens, 12)
    assert.equal(shell.isError, true)
    assert.equal(other.exitCode, undefined)
    assert.equal(other.resultTokens, undefined)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
