import { create } from 'zustand'
import type { Session, SessionStats, SearchQuery } from '@/types'
import { getSessionProjectPaths, normalizeProjectPath } from '@/utils/project-path'

interface SessionStore {
  sessions: Session[]
  filteredSessions: Session[]
  stats: SessionStats | null
  loading: boolean
  error: string | null
  query: SearchQuery

  setSessions: (sessions: Session[]) => void
  setFilteredSessions: (sessions: Session[]) => void
  setStats: (stats: SessionStats) => void
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
  
  addSession: (session: Session) => void
  updateSession: (session: Session) => void
  deleteSession: (id: string) => void
  
  search: (query: SearchQuery) => void
  clearFilters: () => void
}

const DEFAULT_QUERY: SearchQuery = {
  sortBy: 'updated',
  sortOrder: 'desc',
}

export const useSessionStore = create<SessionStore>((set, get) => ({
  sessions: [],
  filteredSessions: [],
  stats: null,
  loading: false,
  error: null,
  query: DEFAULT_QUERY,

  setSessions: (sessions) => {
    set({ sessions })
    get().search(get().query)
    updateStats(sessions)
  },

  setFilteredSessions: (filteredSessions) => set({ filteredSessions }),
  setStats: (stats) => set({ stats }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),

  addSession: (session) => {
    const { sessions } = get()
    const updated = [session, ...sessions]
    get().setSessions(updated)
  },

  updateSession: (session) => {
    const { sessions } = get()
    const updated = sessions.map((s) => (s.id === session.id ? session : s))
    get().setSessions(updated)
  },

  deleteSession: (id) => {
    const { sessions } = get()
    const updated = sessions.filter((s) => s.id !== id)
    get().setSessions(updated)
  },

  search: (query) => {
    const { sessions } = get()
    let filtered = [...sessions]

    if (query.text?.trim()) {
      const rawText = query.text.trim()
      const prefix = /^(user|assistant|tool):(.*)$/i.exec(rawText)
      const scope = prefix?.[1].toLowerCase()
      const text = (prefix ? prefix[2] : rawText).trim().toLowerCase()

      if (text) {
        filtered = filtered.filter((session) => {
          if (scope === 'user') {
            return session.messages.some(
              (message) => message.role === 'user' && message.content.toLowerCase().includes(text)
            )
          }

          if (scope === 'assistant') {
            return session.messages.some(
              (message) =>
                message.role === 'assistant' &&
                (message.content.toLowerCase().includes(text) ||
                  message.reasoning?.toLowerCase().includes(text))
            )
          }

          if (scope === 'tool') {
            return session.messages.some((message) =>
              message.toolCalls?.some(
                (toolCall) =>
                  toolCall.name.toLowerCase().includes(text) ||
                  (JSON.stringify(toolCall.input) || '').toLowerCase().includes(text) ||
                  toolCall.result?.toLowerCase().includes(text)
              )
            )
          }

          return (
            session.title.toLowerCase().includes(text) ||
            session.compactions?.some(
              (compaction) =>
                compaction.summary.toLowerCase().includes(text) ||
                compaction.systemMessage?.toLowerCase().includes(text)
            ) ||
            session.messages.some(
              (message) =>
                message.content.toLowerCase().includes(text) ||
                message.reasoning?.toLowerCase().includes(text) ||
                message.toolCalls?.some(
                  (toolCall) =>
                    toolCall.name.toLowerCase().includes(text) ||
                    (JSON.stringify(toolCall.input) || '').toLowerCase().includes(text) ||
                    toolCall.result?.toLowerCase().includes(text)
                )
            )
          )
        })
      }
    }

    if (query.harness) {
      filtered = filtered.filter((s) => s.harness === query.harness)
    }

    if (query.project) {
      const project = normalizeProjectPath(query.project)
      filtered = filtered.filter((s) =>
        getSessionProjectPaths(s).some((path) => normalizeProjectPath(path) === project)
      )
    }

    if (query.tags && query.tags.length > 0) {
      filtered = filtered.filter((s) =>
        query.tags!.some((tag) => s.metadata?.tags?.includes(tag))
      )
    }

    if (query.dateFrom) {
      filtered = filtered.filter((s) => s.created >= query.dateFrom!)
    }

    if (query.dateTo) {
      filtered = filtered.filter((s) => s.created <= query.dateTo!)
    }

    // Sort
    const sortBy = query.sortBy || 'updated'
    const sortOrder = query.sortOrder || 'desc'
    const multiplier = sortOrder === 'asc' ? 1 : -1

    filtered.sort((a, b) => {
      let aVal = 0
      let bVal = 0

      if (sortBy === 'created') {
        aVal = a.created
        bVal = b.created
      } else if (sortBy === 'updated') {
        aVal = a.updated
        bVal = b.updated
      }

      return (aVal - bVal) * multiplier
    })

    set({ filteredSessions: filtered, query })
  },

  clearFilters: () => {
    get().search(DEFAULT_QUERY)
  },
}))

function updateStats(sessions: Session[]) {
  if (sessions.length === 0) {
    useSessionStore.setState({ stats: null })
    return
  }

  const sessionsByHarness: Record<string, number> = {}
  let totalMessages = 0
  const tags = new Set<string>()
  let oldest: number | null = null
  let newest: number | null = null

  sessions.forEach((s) => {
    sessionsByHarness[s.harness] = (sessionsByHarness[s.harness] || 0) + 1
    totalMessages += s.messages.length
    s.metadata?.tags?.forEach((tag) => tags.add(tag))
    if (Number.isFinite(s.created) && s.created > 0) {
      oldest = oldest === null ? s.created : Math.min(oldest, s.created)
    }
    if (Number.isFinite(s.updated) && s.updated > 0) {
      newest = newest === null ? s.updated : Math.max(newest, s.updated)
    }
  })

  useSessionStore.setState({
    stats: {
      totalSessions: sessions.length,
      sessionsByHarness: sessionsByHarness as any,
      totalMessages,
      avgMessagesPerSession: totalMessages / sessions.length,
      oldestSession: oldest,
      newestSession: newest,
      uniqueTags: Array.from(tags),
    },
  })
}
