import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'vite'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

test('session view renders assistant GFM tables while leaving user messages as text', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  try {
    const { SessionView } = await server.ssrLoadModule('/src/components/SessionView.tsx')
    const table = [
      '| part | byte column | rows | sprite idx |',
      '|---|---|---|---|',
      '| head + body | x=168 | y 149–167 | **90** (frame 1), then unregistered frames at bank 0xACF5/0xACD6/0xACAE |',
      '| left arm | x=160 | ~y 151–162 | **87/88/89** (the 8×7 family) |',
      '| right arm | x=176 + 184 | ~y 153–162 | **86** + partners |',
    ].join('\n')
    const session = {
      id: 'table', title: 'Table', harness: 'other', created: 1, updated: 2,
      messages: [
        { id: 'u', role: 'user', content: table, timestamp: 1 },
        { id: 'a', role: 'assistant', content: table, timestamp: 2 },
      ],
    }
    const html = renderToStaticMarkup(React.createElement(SessionView, { session, onBack() {} }))
    assert.equal((html.match(/<table>/g) || []).length, 1)
    assert.equal((html.match(/<th>/g) || []).length, 4)
    assert.equal((html.match(/<td>/g) || []).length, 12)
    assert.match(html, /<strong>90<\/strong>/)
    assert.match(html, /\| part \| byte column \| rows \| sprite idx \|/)
  } finally {
    await server.close()
  }
})

test('Claude user context is collapsed and rendered as Markdown without hiding surrounding text', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  try {
    const { SessionView } = await server.ssrLoadModule('/src/components/SessionView.tsx')
    const content = 'Before\n<system-reminder>\n# Context\n\n**Important**\n\n| key | value |\n| --- | --- |\n| one | two |\n</system-reminder>\nMiddle\n<system-reminder>Second reminder</system-reminder>\nAfter'
    const session = {
      id: 'reminders', title: 'Reminders', harness: 'claude-code', created: 1, updated: 2,
      messages: [
        { id: 'u', role: 'user', content, timestamp: 1 },
        { id: 'incomplete', role: 'user', content: '<system-reminder>unfinished', timestamp: 2 },
      ],
    }
    const render = (value) => renderToStaticMarkup(React.createElement(SessionView, { session: value, onBack() {} }))
    for (const harness of ['claude-code', 'claude-desktop']) {
      const html = render({ ...session, harness })
      assert.equal((html.match(/<summary[^>]*>System prompt \(system-reminder\)<\/summary>/g) || []).length, 2)
      assert.match(html, /<details class="my-2[^"]*"><summary/)
      assert.match(html, /Before[\s\S]*<h1>Context<\/h1>[\s\S]*<strong>Important<\/strong>[\s\S]*<table>[\s\S]*Middle[\s\S]*Second reminder[\s\S]*After/)
      assert.match(html, /&lt;system-reminder&gt;unfinished/)
    }
    const otherHtml = render({ ...session, harness: 'other' })
    assert.doesNotMatch(otherHtml, /System prompt \(system-reminder\)/)
    assert.match(otherHtml, /&lt;system-reminder&gt;/)

    const assistantHtml = render({
      ...session,
      messages: [{ id: 'a', role: 'assistant', content: '<system-reminder>assistant text</system-reminder>', timestamp: 1 }],
    })
    assert.doesNotMatch(assistantHtml, /System prompt \(system-reminder\)/)

    const commandHtml = render({
      ...session,
      messages: [{
        id: 'command', role: 'user', timestamp: 1,
        content: '[Request interrupted by user for tool use]\n<local-command-caveat>Context</local-command-caveat>\n<command-name>/autocompact</command-name>\n<command-message>autocompact</command-message>\n<command-args>auto all</command-args>\n<local-command-stdout>Output</local-command-stdout>\n<browser_instruction># Browser automation</browser_instruction>\n<user-example>Keep visible</user-example>',
      }],
    })
    assert.match(commandHtml, /\[Request interrupted by user for tool use\]/)
    for (const tag of ['local-command-caveat', 'command-name', 'command-message', 'command-args', 'local-command-stdout']) {
      assert.match(commandHtml, new RegExp(`<summary[^>]*>Claude context \\(${tag}\\)</summary>`))
    }
    assert.match(commandHtml, /System prompt \(browser_instruction\)/)
    assert.match(commandHtml, /<h1>Browser automation<\/h1>/)
    assert.match(commandHtml, /&lt;user-example&gt;Keep visible&lt;\/user-example&gt;/)
  } finally {
    await server.close()
  }
})

test('session view reports recorded usage and successful patch statistics', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  try {
    const { calculateSessionStats } = await server.ssrLoadModule('/src/utils/helpers.ts')
    const { SessionView } = await server.ssrLoadModule('/src/components/SessionView.tsx')
    const patch = [
      '*** Begin Patch',
      '*** Add File: new.txt',
      '+first',
      '+second',
      '*** Update File: old.txt',
      '@@',
      '-old',
      '+new',
      '*** Delete File: gone.txt',
      '*** End Patch',
    ].join('\n')
    const session = {
      id: 'one', title: 'Session', harness: 'other', created: 1, updated: 2,
      messages: [
        { id: 'u', role: 'user', content: 'hello', timestamp: 1 },
        { id: 'a', role: 'assistant', content: '', timestamp: 2, tokens: { input: 100, output: 20, reasoning: 5, cacheRead: 300, cacheWrite: 80 }, toolCalls: [
          { id: 'p', name: 'apply_patch', input: patch, result: 'done' },
          { id: 'p2', name: 'apply_patch', input: { patch: '*** Begin Patch\n*** Update File: old.txt\n@@\n+extra\n*** End Patch' }, result: 'done' },
          { id: 'edit', name: 'edit', input: { path: 'other.txt', old_str: 'a', new_str: 'b' }, result: 'done' },
          { id: 'failed', name: 'apply_patch', input: patch, result: 'failed', isError: true },
          { id: 'pending', name: 'apply_patch', input: patch },
        ] },
      ],
    }
    const stats = calculateSessionStats(session)
    assert.equal(stats.moveCount, 1)
    assert.equal(stats.tokenStats.total, 500)
    assert.equal(stats.tokenStats.cacheRead, 300)
    assert.equal(stats.tokenStats.cacheWrite, 80)
    assert.equal(stats.tokenStats.reasoning, 5)
    assert.deepEqual(stats.fileStats, { created: 1, updated: 2, deleted: 1, added: 4, removed: 1 })
    const html = renderToStaticMarkup(React.createElement(SessionView, { session, onBack() {} }))
    assert.match(html, /Moves \(user messages\)/)
    assert.match(html, /Total tokens/)
    assert.match(html, /Cache read tokens/)
    assert.match(html, /Reasoning tokens/)
    assert.match(html, /Lines removed/)
    assert.match(html, /successful recorded apply_patch and edit/)

    const empty = { ...session, messages: [{ id: 'u', role: 'user', content: 'hi', timestamp: 1 }] }
    const emptyStats = calculateSessionStats(empty)
    assert.equal(emptyStats.tokenStats.hasInput, false)
    assert.equal(emptyStats.fileStats, undefined)
    const emptyHtml = renderToStaticMarkup(React.createElement(SessionView, { session: empty, onBack() {} }))
    assert.match(emptyHtml, /Unavailable/)

    const editOnly = { ...session, messages: [session.messages[1]] }
    editOnly.messages = [{ ...editOnly.messages[0], toolCalls: [session.messages[1].toolCalls[2]] }]
    assert.deepEqual(calculateSessionStats(editOnly).fileStats,
      { created: 0, updated: 1, deleted: 0, added: undefined, removed: undefined })
  } finally {
    await server.close()
  }
})

test('session view collapses consecutive assistant activity without hiding replies', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' })
  try {
    const { SessionView } = await server.ssrLoadModule('/src/components/SessionView.tsx')
    const session = {
      id: 'conversation', title: 'Conversation', harness: 'other', created: 1, updated: 7,
      messages: [
        { id: 'u1', role: 'user', content: 'First question', timestamp: 1 },
        { id: 'a1', role: 'assistant', content: '', timestamp: 2, toolCalls: [{ id: 't1', name: 'search', result: 'found' }] },
        { id: 'a2', role: 'assistant', content: '  ', timestamp: 3, reasoning: 'Thinking' },
        { id: 'a3', role: 'assistant', content: 'First reply', timestamp: 4, toolCalls: [{ id: 't2', name: 'read', result: 'done' }] },
        { id: 'u2', role: 'user', content: 'Second question', timestamp: 5 },
        { id: 'a4', role: 'assistant', content: '', timestamp: 6, toolCalls: [{ id: 't3', name: 'edit' }] },
      ],
      compactions: [{ id: 'c', timestamp: 6.5, summary: 'Compacted' }],
    }
    const html = renderToStaticMarkup(React.createElement(SessionView, { session, onBack() {} }))
    const summaries = [...html.matchAll(/<details([^>]*)><summary[^>]*>([^<]*)<\/summary>/g)]
    assert.deepEqual(summaries.map((match) => match[2]).filter((text) => text.startsWith('Assistant activity')), [
      'Assistant activity (2)', 'Assistant activity (1)',
    ])
    assert.ok(summaries.filter((match) => /^(Assistant activity|Tool calls)/.test(match[2]))
      .every((match) => !/\bopen\b/.test(match[1])))
    assert.match(html, /Tool calls \(1\)/)
    assert.ok(html.indexOf('First question') < html.indexOf('Assistant activity (2)'))
    assert.ok(html.indexOf('Thinking') < html.indexOf('First reply'))
    assert.ok(html.indexOf('First reply') < html.indexOf('Second question'))
    assert.ok(html.indexOf('Assistant activity (1)') < html.indexOf('Compacted'))
    assert.match(html, /search/)
    assert.match(html, /found/)
  } finally {
    await server.close()
  }
})
