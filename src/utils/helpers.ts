import type { Session, SessionHarness } from '@/types'

export function generateSessionId(): string {
  return `session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
}

export function getHarnessColor(harness: SessionHarness): string {
  const colors: Record<SessionHarness, string> = {
    'claude-code': 'bg-purple-100 text-purple-800',
    'claude-desktop': 'bg-orange-100 text-orange-800',
    'openai-code': 'bg-green-100 text-green-800',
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
    'openai-code': 'OpenAI Code',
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
    total: 0,
  }

  session.messages.forEach((msg) => {
    if (msg.tokens?.input) tokenStats.input += msg.tokens.input
    if (msg.tokens?.output) tokenStats.output += msg.tokens.output
  })

  tokenStats.total = tokenStats.input + tokenStats.output

  return {
    messageCount: session.messages.length,
    tokenStats,
    duration: session.updated - session.created,
    lastActivity: formatDate(session.updated),
  }
}
