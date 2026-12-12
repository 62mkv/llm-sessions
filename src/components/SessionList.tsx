import React from 'react'
import { MessageSquare, Calendar, Tags } from 'lucide-react'
import { useSessionStore } from '@/store/sessions'
import { formatDate, getHarnessColor, getHarnessLabel, getSessionSummary } from '@/utils/helpers'
import type { Session } from '@/types'

interface SessionListProps {
  onSelectSession?: (session: Session) => void
  selectedId?: string
}

export const SessionList: React.FC<SessionListProps> = ({ onSelectSession, selectedId }) => {
  const { filteredSessions, loading } = useSessionStore()

  if (filteredSessions.length === 0) {
    return (
      <div className="rounded-lg border border-gray-200 bg-gray-50 p-8 text-center">
        <p className="text-gray-500">
          {loading
            ? 'Indexing local sessions from your AI profiles...'
            : 'No local sessions found. Import a session file or check supported profile paths.'}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {filteredSessions.map((session) => (
        <div
          key={session.id}
          onClick={() => onSelectSession?.(session)}
          className={`cursor-pointer rounded-lg border border-gray-200 p-4 transition-all hover:border-purple-500 hover:shadow-md ${
            selectedId === session.id ? 'border-purple-500 bg-purple-50' : 'bg-white'
          }`}
        >
          <div className="mb-2 flex items-start justify-between">
            <h3 className="font-semibold text-gray-900">{session.title}</h3>
            <span className={`rounded-full px-3 py-1 text-xs font-medium ${getHarnessColor(session.harness)}`}>
              {getHarnessLabel(session.harness)}
            </span>
          </div>

          <p className="mb-3 text-sm text-gray-600">{getSessionSummary(session)}</p>

          <div className="flex flex-wrap gap-4 text-xs text-gray-500">
            <div className="flex items-center gap-1">
              <MessageSquare className="h-4 w-4" />
              {session.messages.length} messages
            </div>
            <div className="flex items-center gap-1">
              <Calendar className="h-4 w-4" />
              {formatDate(session.updated)}
            </div>
            {session.metadata?.tags && session.metadata.tags.length > 0 && (
              <div className="flex items-center gap-1">
                <Tags className="h-4 w-4" />
                {session.metadata.tags.join(', ')}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
