import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'vite'

test('groups and filters equivalent Windows project paths without merging case-sensitive paths', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  try {
    const { useSessionStore } = await server.ssrLoadModule('/src/store/sessions.ts')
    const { normalizeProjectPath, getProjectOptions } = await server.ssrLoadModule('/src/utils/project-path.ts')
    const paths = ['C:\\Work\\Project', 'c:/work/project/', '/work/Project', '/work/project']
    const sessions = paths.map((cwd, index) => ({
      id: `${index}`, title: cwd, harness: 'other', created: 1, updated: 1, messages: [], metadata: { cwd },
    }))
    useSessionStore.getState().setSessions(sessions)
    const options = getProjectOptions(sessions)
    assert.equal(options.length, 3)
    assert.deepEqual(options.find(([key]) => key === 'c:\\work\\project'), ['c:\\work\\project', 'C:\\Work\\Project'])
    assert.ok(options.some(([key]) => key === '/work/Project'))
    assert.ok(options.some(([key]) => key === '/work/project'))
    useSessionStore.getState().search({ project: 'C:\\WORK\\PROJECT\\' })
    assert.deepEqual(useSessionStore.getState().filteredSessions.map((session) => session.id), ['0', '1'])
    useSessionStore.getState().setSessions([...sessions].reverse())
    assert.deepEqual(useSessionStore.getState().filteredSessions.map((session) => session.id), ['1', '0'])
    useSessionStore.getState().search({ project: '/work/Project' })
    assert.deepEqual(useSessionStore.getState().filteredSessions.map((session) => session.id), ['2'])
    assert.equal(normalizeProjectPath('C:\\\\'), normalizeProjectPath('c:/'))
    assert.equal(normalizeProjectPath('\\\\Server\\Share\\Project\\'), normalizeProjectPath('//server/share/project'))
    assert.notEqual(normalizeProjectPath('C:relative'), normalizeProjectPath('c:relative'))
  } finally {
    await server.close()
  }
})

test('filters Desktop sessions by every selected project instead of their internal working directory', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  try {
    const { useSessionStore } = await server.ssrLoadModule('/src/store/sessions.ts')
    const { getProjectOptions } = await server.ssrLoadModule('/src/utils/project-path.ts')
    const sessions = [
      { id: 'multi', title: 'Multi', harness: 'claude-desktop', created: 1, updated: 1, messages: [],
        metadata: { cwd: 'internal/outputs', projectPaths: ['C:\\Work\\One', 'C:\\Work\\Two'] } },
      { id: 'none', title: 'No folder', harness: 'claude-desktop', created: 1, updated: 1, messages: [],
        metadata: { cwd: 'internal/other', projectPaths: ['Claude Desktop'] } },
      { id: 'ordinary', title: 'Ordinary', harness: 'claude-code', created: 1, updated: 1, messages: [],
        metadata: { cwd: 'c:/work/one/' } },
    ]
    useSessionStore.getState().setSessions(sessions)
    assert.deepEqual(new Set(getProjectOptions(sessions).map(([key]) => key)),
      new Set(['c:\\work\\one', 'c:\\work\\two', 'Claude Desktop']))
    for (const [project, expected] of [
      ['c:/work/one', ['multi', 'ordinary']],
      ['C:\\WORK\\TWO', ['multi']],
      ['Claude Desktop', ['none']],
      ['internal/outputs', []],
    ]) {
      useSessionStore.getState().search({ project })
      assert.deepEqual(useSessionStore.getState().filteredSessions.map((session) => session.id), expected)
    }
  } finally {
    await server.close()
  }
})

test('preserves filters when sessions are replaced and searches compaction summaries', async () => {
  const server = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  })
  try {
    const { useSessionStore } = await server.ssrLoadModule('/src/store/sessions.ts')
    const sessions = [
      {
        id: 'one',
        title: 'First',
        harness: 'pi',
        created: 1,
        updated: 2,
        metadata: { cwd: 'project' },
        messages: [{ id: 'm', role: 'assistant', content: '', timestamp: 1, toolCalls: [{ id: 't', name: 'tool' }] }],
        compactions: [{ id: 'c', timestamp: 2, summary: 'condensed context' }],
      },
      {
        id: 'two',
        title: 'Second',
        harness: 'other',
        created: 1,
        updated: 2,
        messages: [],
      },
    ]
    useSessionStore.getState().setSessions(sessions)
    const query = { text: 'condensed context', harness: 'pi', project: 'project' }
    useSessionStore.getState().search(query)
    assert.deepEqual(useSessionStore.getState().filteredSessions.map((session) => session.id), ['one'])
    useSessionStore.getState().setSessions([...sessions])
    assert.deepEqual(useSessionStore.getState().query, query)
    assert.deepEqual(useSessionStore.getState().filteredSessions.map((session) => session.id), ['one'])
    useSessionStore.getState().search({ text: 'not found' })
    assert.deepEqual(useSessionStore.getState().filteredSessions, [])
  } finally {
    await server.close()
  }
})

test('search prefixes limit matching to user, assistant, or tool content', async () => {
  const server = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  })
  try {
    const { useSessionStore } = await server.ssrLoadModule('/src/store/sessions.ts')
    const sessions = [
      {
        id: 'one',
        title: 'Search target',
        harness: 'pi',
        created: 1,
        updated: 2,
        messages: [
          { id: 'u', role: 'user', content: 'needle in user', timestamp: 1 },
          {
            id: 'a',
            role: 'assistant',
            content: 'assistant reply',
            timestamp: 2,
            toolCalls: [{ id: 't', name: 'ordinary-tool', result: 'completed' }],
          },
        ],
      },
      {
        id: 'two',
        title: 'Assistant session',
        harness: 'pi',
        created: 1,
        updated: 2,
        messages: [
          { id: 'a2', role: 'assistant', content: '', reasoning: 'needle in reasoning', timestamp: 1 },
        ],
      },
      {
        id: 'three',
        title: 'Tool session',
        harness: 'pi',
        created: 1,
        updated: 2,
        messages: [
          {
            id: 'a3',
            role: 'assistant',
            content: 'tool response',
            timestamp: 1,
            toolCalls: [{ id: 't3', name: 'needle-tool', input: { value: 'needle input' }, result: 'needle result' }],
          },
        ],
      },
      {
        id: 'four',
        title: 'Another user session',
        harness: 'pi',
        created: 1,
        updated: 2,
        messages: [{ id: 'u4', role: 'user', content: 'another needle', timestamp: 1 }],
      },
    ]
    useSessionStore.getState().setSessions(sessions)

    for (const [prefix, expected] of [
      ['user:', ['one', 'four']],
      ['assistant:', ['two']],
      ['tool:', ['three']],
    ]) {
      useSessionStore.getState().search({ text: `${prefix} needle` })
      assert.deepEqual(useSessionStore.getState().filteredSessions.map((session) => session.id), expected)
    }

    useSessionStore.getState().search({ text: 'Search target' })
    assert.deepEqual(useSessionStore.getState().filteredSessions.map((session) => session.id), ['one'])
    useSessionStore.getState().search({ text: 'needle' })
    assert.deepEqual(useSessionStore.getState().filteredSessions.map((session) => session.id), [
      'one',
      'two',
      'three',
      'four',
    ])
  } finally {
    await server.close()
  }
})

test('date statistics exclude missing timestamps', async () => {
  const server = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  })
  try {
    const { useSessionStore } = await server.ssrLoadModule('/src/store/sessions.ts')
    const session = {
      id: 'known-date',
      title: 'Known date',
      harness: 'pi',
      created: 100,
      updated: 200,
      messages: [],
    }
    const missingDateSession = {
      ...session,
      id: 'missing-date',
      created: 0,
      updated: 0,
    }

    useSessionStore.getState().setSessions([session, missingDateSession])
    assert.equal(useSessionStore.getState().stats.oldestSession, 100)
    assert.equal(useSessionStore.getState().stats.newestSession, 200)

    useSessionStore.getState().setSessions([missingDateSession])
    assert.equal(useSessionStore.getState().stats.oldestSession, null)
    assert.equal(useSessionStore.getState().stats.newestSession, null)
  } finally {
    await server.close()
  }
})
