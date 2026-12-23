import type { Session, SessionHarness } from '@/types'

export function generateSessionId(): string {
  return `session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
}

export function getHarnessColor(harness: SessionHarness): string {
  const colors: Record<SessionHarness, string> = {
    'claude-code': 'bg-purple-100 text-purple-800',
    'claude-desktop': 'bg-orange-100 text-orange-800',
    codex: 'bg-green-100 text-green-800',
    'github-copilot': 'bg-gray-100 text-gray-800',
    'pi': 'bg-blue-100 text-blue-800',
    'opencode': 'bg-teal-100 text-teal-800',
    'other': 'bg-yellow-100 text-yellow-800',
  }
  return colors[harness]
}

export function getHarnessLabel(harness: SessionHarness): string {
  const labels: Record<SessionHarness, string> = {
    'claude-code': 'Claude Code',
    'claude-desktop': 'Claude Desktop',
    codex: 'OpenAI Codex CLI',
    'github-copilot': 'GitHub Copilot',
    'pi': 'Pi',
    'opencode': 'OpenCode',
    'other': 'Other',
  }
  return labels[harness]
}

export function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function getSessionSummary(session: Session): string {
  if (!session.messages.length) return 'No messages'
  const firstMessage = session.messages[0]?.content || ''
  return firstMessage.substring(0, 100) + (firstMessage.length > 100 ? '...' : '')
}

export async function loadSessionsFromFiles(files: FileList): Promise<Session[]> {
  const sessions: Session[] = []

  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    if (!file.name.endsWith('.json')) continue

    try {
      const text = await file.text()
      const data = JSON.parse(text)

      if (Array.isArray(data)) {
        sessions.push(...data)
      } else if (data.id && data.messages) {
        sessions.push(data)
      }
    } catch (error) {
      console.error(`Failed to parse ${file.name}:`, error)
    }
  }

  return sessions
}

export interface LocalSessionIndex {
  sessions: Session[]
  scannedFiles: number
  fetchedFiles: number
  failedFiles: number
  scannedRoots: string[]
  indexedAt: number
  elapsedMs: number
}

export async function loadLocalSessions(forceRefresh = false): Promise<LocalSessionIndex> {
  const query = forceRefresh ? '?refresh=1' : ''
  const response = await fetch(`/api/local-sessions${query}`, {
    headers: { Accept: 'application/json' },
  })

  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error || `Local indexing failed with status ${response.status}`)
  }

  return response.json()
}

export function exportSessionsToJSON(sessions: Session[]): string {
  return JSON.stringify(sessions, null, 2)
}

export function calculateSessionStats(session: Session) {
  const tokenStats = {
    input: 0,
    output: 0,
    reasoning: 0,
    cacheRead: 0,
    cacheWrite: 0,
    total: 0,
    hasInput: false,
    hasOutput: false,
    hasReasoning: false,
    hasCacheRead: false,
    hasCacheWrite: false,
  }

  session.messages.forEach((msg) => {
    if (msg.tokens?.input !== undefined) {
      tokenStats.input += msg.tokens.input
      tokenStats.hasInput = true
    }
    if (msg.tokens?.output !== undefined) {
      tokenStats.output += msg.tokens.output
      tokenStats.hasOutput = true
    }
    if (msg.tokens?.reasoning !== undefined) {
      tokenStats.reasoning += msg.tokens.reasoning
      tokenStats.hasReasoning = true
    }
    if (msg.tokens?.cacheRead !== undefined) {
      tokenStats.cacheRead += msg.tokens.cacheRead
      tokenStats.hasCacheRead = true
    }
    if (msg.tokens?.cacheWrite !== undefined) {
      tokenStats.cacheWrite += msg.tokens.cacheWrite
      tokenStats.hasCacheWrite = true
    }
  })

  tokenStats.total =
    tokenStats.input + tokenStats.output + tokenStats.cacheRead + tokenStats.cacheWrite

  return {
    messageCount: session.messages.length,
    moveCount: session.messages.filter((message) => message.role === 'user').length,
    tokenStats,
    fileStats: calculatePatchStats(session),
    duration: session.updated - session.created,
    lastActivity: formatDate(session.updated),
  }

  function calculatePatchStats(session: Session) {
    const files = { created: new Set<string>(), updated: new Set<string>(), deleted: new Set<string>() }
    let added = 0
    let removed = 0
    let hasFileChanges = false
    let hasPatch = false

    for (const message of session.messages) {
      for (const call of message.toolCalls || []) {
        if (call.isError || call.result === undefined) continue
        if (call.name === 'edit' && call.input && typeof call.input === 'object' &&
            'path' in call.input && typeof call.input.path === 'string' && call.input.path &&
            'old_str' in call.input && 'new_str' in call.input) {
          files.updated.add(call.input.path)
          hasFileChanges = true
          continue
        }
        if (call.name !== 'apply_patch') continue
        const input = typeof call.input === 'string'
          ? call.input
          : call.input && typeof call.input === 'object' && 'patch' in call.input
            ? call.input.patch
            : undefined
        if (typeof input !== 'string') continue
        const lines = input.split(/\r?\n/)
        if (lines[0] !== '*** Begin Patch' || !lines.includes('*** End Patch')) continue
        let action: keyof typeof files | undefined
        for (const line of lines) {
          if (line === '*** End Patch') break
          const header = /^\*\*\* (Add|Update|Delete) File: (.+)$/.exec(line)
          if (header) {
            action = header[1] === 'Add' ? 'created' : header[1] === 'Update' ? 'updated' : 'deleted'
            files[action].add(header[2])
            hasFileChanges = true
            hasPatch = true
          } else if (action === 'created' || action === 'updated') {
            if (line.startsWith('+')) added++
            else if (action === 'updated' && line.startsWith('-')) removed++
          }
        }
      }
    }

    return hasFileChanges
      ? { created: files.created.size, updated: files.updated.size, deleted: files.deleted.size,
          added: hasPatch ? added : undefined, removed: hasPatch ? removed : undefined }
      : undefined
  }
}
