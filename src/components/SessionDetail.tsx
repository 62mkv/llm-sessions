import React from 'react'
import { MessageCircle, User, Copy, Check } from 'lucide-react'
import { formatDate, calculateSessionStats } from '@/utils/helpers'
import type { Session } from '@/types'

interface SessionDetailProps {
  session: Session | null
  onClose?: () => void
}

export const SessionDetail: React.FC<SessionDetailProps> = ({ session, onClose }) => {
  const [copiedId, setCopiedId] = React.useState<string | null>(null)

  if (!session) {
    return (
      <div className="rounded-lg border border-gray-200 bg-gray-50 p-8 text-center">
        <p className="text-gray-500">Select a session to view details</p>
      </div>
    )
  }

  const stats = calculateSessionStats(session)

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <div className="mb-4">
          <h2 className="mb-2 text-2xl font-bold text-gray-900">{session.title}</h2>
          <p className="text-sm text-gray-500">ID: {session.id}</p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs font-medium text-gray-500">Messages</p>
            <p className="text-lg font-semibold text-gray-900">{stats.messageCount}</p>
          </div>
          <div>
            <p className="text-xs font-medium text-gray-500">Last Activity</p>
            <p className="text-lg font-semibold text-gray-900">{stats.lastActivity}</p>
          </div>
          {session.metadata?.model && (
            <div>
              <p className="text-xs font-medium text-gray-500">Model</p>
              <p className="text-lg font-semibold text-gray-900">{session.metadata.model}</p>
            </div>
          )}
          {stats.tokenStats.total > 0 && (
            <div>
              <p className="text-xs font-medium text-gray-500">Tokens</p>
              <p className="text-lg font-semibold text-gray-900">{stats.tokenStats.total.toLocaleString()}</p>
            </div>
          )}
        </div>

        {session.metadata?.tags && session.metadata.tags.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-xs font-medium text-gray-500">Tags</p>
            <div className="flex flex-wrap gap-2">
              {session.metadata.tags.map((tag) => (
                <span key={tag} className="rounded-full bg-purple-100 px-3 py-1 text-xs text-purple-800">
                  {tag}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="space-y-4">
        <h3 className="font-semibold text-gray-900">Messages ({session.messages.length})</h3>
        <div className="max-h-96 space-y-4 overflow-y-auto">
          {session.messages.map((message, idx) => (
            <div
              key={message.id || idx}
              className={`rounded-lg p-4 ${
                message.role === 'user' ? 'bg-blue-50' : 'bg-gray-50'
              } border border-gray-200`}
            >
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {message.role === 'user' ? (
                    <User className="h-4 w-4 text-blue-600" />
                  ) : (
                    <MessageCircle className="h-4 w-4 text-gray-600" />
                  )}
                  <span className="font-semibold capitalize text-gray-900">{message.role}</span>
                </div>
                <button
                  onClick={() => copyToClipboard(message.content, `msg-${idx}`)}
                  className="rounded p-1 hover:bg-gray-200"
                  title="Copy message"
                >
                  {copiedId === `msg-${idx}` ? (
                    <Check className="h-4 w-4 text-green-600" />
                  ) : (
                    <Copy className="h-4 w-4 text-gray-400" />
                  )}
                </button>
              </div>
              <p className="whitespace-pre-wrap text-sm text-gray-700">{message.content}</p>
              <div className="mt-2 text-xs text-gray-500">
                {formatDate(message.timestamp)}
                {message.tokens && (
                  <span className="ml-2">
                    • {(message.tokens.input ?? 0).toLocaleString()} input ·{' '}
                    {(message.tokens.output ?? 0).toLocaleString()} output
                    {message.tokens.cacheWrite !== undefined &&
                      ` · ${message.tokens.cacheWrite.toLocaleString()} cache write`}
                    {message.tokens.cacheRead !== undefined &&
                      ` · ${message.tokens.cacheRead.toLocaleString()} cache read`}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
