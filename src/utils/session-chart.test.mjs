import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'vite'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

test('activity chart groups dated sessions, fills gaps, and uses the existing token accounting', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  try {
    const { buildSessionChart } = await server.ssrLoadModule('/src/utils/session-chart.ts')
    const session = (day, tokens) => ({
      id: String(day), title: 'test', harness: 'other',
      created: new Date(2026, 11, day, 12).getTime(), updated: 1,
      messages: [{ id: 'm', role: 'assistant', content: '', timestamp: 1, tokens }],
    })
    const first = session(1, { input: 10, output: 5, cacheRead: 20, cacheWrite: 2, reasoning: 3 })
    const last = session(3, undefined)
    const invalid = { ...first, created: 0 }
    const daily = buildSessionChart([last, invalid, first])
    assert.equal(daily.period, 'day')
    assert.equal(daily.omitted, 1)
    assert.deepEqual(daily.buckets.map(({ sessions, tokens, measuredSessions }) => [sessions, tokens, measuredSessions]),
      [[1, 37, 1], [0, 0, 0], [1, 0, 0]])
    assert.equal(buildSessionChart([first, session(21)]).period, 'day')
    const weekly = buildSessionChart([first, session(22, { output: 0 })])
    assert.equal(weekly.period, 'week')
    assert.equal(weekly.buckets.length, 4)
    assert.deepEqual(weekly.buckets.map(({ sessions, measuredSessions }) => [sessions, measuredSessions]),
      [[1, 1], [0, 0], [0, 0], [1, 1]])
    assert.deepEqual(buildSessionChart([invalid]), { period: 'day', buckets: [], omitted: 1 })

    const { SessionChart } = await server.ssrLoadModule('/src/components/SessionChart.tsx')
    const html = renderToStaticMarkup(React.createElement(SessionChart))
    assert.match(html, /type="radio" name="chart-metric" checked=""/)
    assert.match(html, /No sessions with a valid start date to chart/)
  } finally {
    await server.close()
  }
})
