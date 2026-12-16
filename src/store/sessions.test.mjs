import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'vite'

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
