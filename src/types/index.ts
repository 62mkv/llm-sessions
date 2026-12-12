export type SessionHarness = 'claude-code' | 'openai-code' | 'github-copilot' | 'pi' | 'other'

export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
  tokens?: {
    input?: number
    output?: number
  }
}

export interface Session {
  id: string
  title: string
  harness: SessionHarness
  created: number
  updated: number
  messages: Message[]
  metadata?: {
    model?: string
    temperature?: number
    maxTokens?: number
    tags?: string[]
    notes?: string
    cwd?: string
    sourcePath?: string
    readOnly?: boolean
  }
}

export interface SessionStats {
  totalSessions: number
  sessionsByHarness: Record<SessionHarness, number>
  totalMessages: number
  avgMessagesPerSession: number
  oldestSession: number
  newestSession: number
  uniqueTags: string[]
}

export interface SearchQuery {
  text?: string
  harness?: SessionHarness
  tags?: string[]
  dateFrom?: number
  dateTo?: number
  sortBy?: 'created' | 'updated' | 'relevance'
  sortOrder?: 'asc' | 'desc'
}
