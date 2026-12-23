export type SessionHarness =
  | 'claude-code'
  | 'claude-desktop'
  | 'codex'
  | 'github-copilot'
  | 'pi'
  | 'opencode'
  | 'other'

export interface ToolCall {
  id: string
  name: string
  input?: unknown
  result?: string
  isError?: boolean
  exitCode?: number
  resultTokens?: number
  fileChange?: {
    action?: 'created' | 'updated'
    added?: number
    removed?: number
  }
}

export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
  reasoning?: string
  toolCalls?: ToolCall[]
  tokens?: {
    input?: number
    output?: number
    reasoning?: number
    cacheRead?: number
    cacheWrite?: number
  }
}

export interface Compaction {
  id: string
  timestamp: number
  summary: string
  firstKeptEntryId?: string
  retainedMessageIds?: string[]
  retainedEntries?: unknown[]
  tokensBefore?: number
  systemMessage?: string
}

export interface Session {
  id: string
  title: string
  harness: SessionHarness
  created: number
  updated: number
  messages: Message[]
  compactions?: Compaction[]
  metadata?: {
    model?: string
    temperature?: number
    maxTokens?: number
    tags?: string[]
    notes?: string
    cwd?: string
    projectPaths?: string[]
    sourcePath?: string
    readOnly?: boolean
  }
}

export interface SessionStats {
  totalSessions: number
  sessionsByHarness: Record<SessionHarness, number>
  totalMessages: number
  avgMessagesPerSession: number
  oldestSession: number | null
  newestSession: number | null
  uniqueTags: string[]
}

export interface SearchQuery {
  text?: string
  harness?: SessionHarness
  project?: string
  tags?: string[]
  dateFrom?: number
  dateTo?: number
  sortBy?: 'created' | 'updated' | 'relevance'
  sortOrder?: 'asc' | 'desc'
}
