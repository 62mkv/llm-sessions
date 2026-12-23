import React from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  FileText,
  MessageCircle,
  Terminal,
  User,
} from 'lucide-react'
import type { Compaction, Message, Session, ToolCall } from '@/types'
import { FilesView, ToolCallsView } from './SessionTables'
import {
  calculateSessionStats,
  formatDate,
  getHarnessColor,
  getHarnessLabel,
} from '@/utils/helpers'

interface SessionViewProps {
  session: Session
  onBack: () => void
}

export const SessionView: React.FC<SessionViewProps> = ({ session, onBack }) => {
  const [copiedId, setCopiedId] = React.useState<string | null>(null)
  const [mode, setMode] = React.useState<'conversation' | 'files' | 'tools'>('conversation')
  const stats = calculateSessionStats(session)
  const collapseClaudeContext = session.harness === 'claude-code' || session.harness === 'claude-desktop'
  const timeline = [
    ...session.messages.map((message) => ({ kind: 'message' as const, timestamp: message.timestamp, message })),
    ...(session.compactions || []).map((compaction) => ({
      kind: 'compaction' as const,
      timestamp: compaction.timestamp,
      compaction,
    })),
  ].sort((a, b) => a.timestamp - b.timestamp)
  const groupedTimeline: (
    | (typeof timeline)[number]
    | { kind: 'activity'; messages: Message[] }
  )[] = []
  for (const entry of timeline) {
    if (entry.kind === 'message' && entry.message.role === 'assistant' && !entry.message.content.trim()) {
      const previous = groupedTimeline[groupedTimeline.length - 1]
      if (previous?.kind === 'activity') {
        previous.messages.push(entry.message)
      } else {
        groupedTimeline.push({ kind: 'activity', messages: [entry.message] })
      }
    } else {
      groupedTimeline.push(entry)
    }
  }

  const copy = async (text: string, id: string) => {
    await navigator.clipboard.writeText(text)
    setCopiedId(id)
    window.setTimeout(() => setCopiedId(null), 1500)
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <button
        onClick={onBack}
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-purple-700 hover:text-purple-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to sessions
      </button>

      <section className="mb-8 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-bold text-gray-900">{session.title}</h1>
            <p className="mt-2 break-all font-mono text-xs text-gray-500">{session.id}</p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${getHarnessColor(session.harness)}`}
          >
            {getHarnessLabel(session.harness)}
          </span>
        </div>

        <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Messages" value={stats.messageCount.toLocaleString()} />
          <Stat label="Moves (user messages)" value={stats.moveCount.toLocaleString()} />
          <Stat label="Last activity" value={stats.lastActivity} />
          <Stat label="Duration" value={formatDuration(stats.duration)} />
          <Stat label="Total tokens" value={stats.tokenStats.total.toLocaleString()} />
          <Stat label="Uncached input tokens" value={stats.tokenStats.hasInput ? stats.tokenStats.input.toLocaleString() : 'Unavailable'} />
          <Stat label="Output tokens" value={stats.tokenStats.hasOutput ? stats.tokenStats.output.toLocaleString() : 'Unavailable'} />
          <Stat label="Cache write tokens" value={stats.tokenStats.hasCacheWrite ? stats.tokenStats.cacheWrite.toLocaleString() : 'Unavailable'} />
          <Stat label="Cache read tokens" value={stats.tokenStats.hasCacheRead ? stats.tokenStats.cacheRead.toLocaleString() : 'Unavailable'} />
          <Stat label="Reasoning tokens" value={stats.tokenStats.hasReasoning ? stats.tokenStats.reasoning.toLocaleString() : 'Unavailable'} />
          <Stat label="Files created" value={stats.fileStats ? stats.fileStats.created.toLocaleString() : 'Unavailable'} />
          <Stat label="Files updated" value={stats.fileStats ? stats.fileStats.updated.toLocaleString() : 'Unavailable'} />
          <Stat label="Files deleted" value={stats.fileStats ? stats.fileStats.deleted.toLocaleString() : 'Unavailable'} />
          <Stat label="Lines added" value={stats.fileStats?.added?.toLocaleString() ?? 'Unavailable'} />
          <Stat label="Lines removed" value={stats.fileStats?.removed?.toLocaleString() ?? 'Unavailable'} />
          {session.metadata?.model && <Stat label="Model" value={session.metadata.model} />}
          {session.metadata?.cwd && (
            <Stat label="Working directory" value={session.metadata.cwd} monospace />
          )}
          {session.metadata?.sourcePath && (
            <Stat label="Source file" value={session.metadata.sourcePath} monospace />
          )}
        </dl>

        <p className="mt-4 text-xs text-gray-500">
          Token counts are recorded usage and may be incomplete; reasoning tokens may be included in output.
          Cached input tokens are included in the total when recorded by the harness.
          File counts cover successful recorded apply_patch and edit calls, including Claude Edit and
          Write calls when their action is known. Line counts cover recorded patches and Claude file
          changes with sufficient metadata; lines removed by file deletion are not included. Counts may
          be incomplete and files are counted once per action.
        </p>

        {session.metadata?.readOnly && (
          <p className="mt-4 flex items-center gap-2 text-xs text-gray-500">
            <FileText className="h-4 w-4" />
            Indexed read-only. The source session file is never modified.
          </p>
        )}
      </section>

      <nav aria-label="Session views" className="mb-5 flex flex-wrap gap-2">
        {([
          ['conversation', 'Conversation'],
          ['files', 'Files'],
          ['tools', 'Tool calls'],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
            className={`rounded-md px-4 py-2 text-sm font-medium ${mode === value ? 'bg-purple-700 text-white' : 'bg-white text-gray-700 hover:bg-gray-100'}`}
          >
            {label}
          </button>
        ))}
      </nav>

      {mode === 'files' ? <FilesView key={session.id} session={session} /> : mode === 'tools' ? (
        <ToolCallsView key={session.id} session={session} />
      ) : <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">
            Conversation history ({session.messages.length})
          </h2>
        </div>
        <div className="space-y-6">
          {groupedTimeline.map((entry, index) =>
            entry.kind === 'message' ? (
              <MessageCard
                key={`message:${entry.message.id}:${index}`}
                message={entry.message}
                collapseClaudeContext={collapseClaudeContext}
                copied={copiedId === entry.message.id}
                onCopy={copy}
              />
            ) : entry.kind === 'activity' ? (
              <details key={`activity:${index}`} className="rounded-lg border border-gray-200 bg-gray-50">
                <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-gray-600">
                  Assistant activity ({entry.messages.length})
                </summary>
                <div className="space-y-3 border-t border-gray-200 p-4">
                  {entry.messages.map((message, messageIndex) => (
                    <MessageCard
                      key={`${message.id}:${messageIndex}`}
                      message={message}
                      collapseClaudeContext={collapseClaudeContext}
                      copied={copiedId === message.id}
                      onCopy={copy}
                    />
                  ))}
                </div>
              </details>
            ) : (
              <CompactionCard
                key={`compaction:${entry.compaction.id}:${index}`}
                compaction={entry.compaction}
                messages={session.messages}
                collapseClaudeContext={collapseClaudeContext}
                copiedId={copiedId}
                onCopy={copy}
              />
            )
          )}
        </div>
      </section>}
    </main>
  )
}

const CompactionCard: React.FC<{
  compaction: Compaction
  messages: Message[]
  collapseClaudeContext: boolean
  copiedId: string | null
  onCopy: (text: string, id: string) => void
}> = ({ compaction, messages, collapseClaudeContext, copiedId, onCopy }) => (
  <article
    id={`compaction-${compaction.id}`}
    data-testid="compaction-card"
    data-compaction-id={compaction.id}
    className="rounded-xl border border-purple-200 bg-purple-50 p-5 shadow-sm"
  >
    <header className="mb-4 flex flex-wrap items-center gap-2">
      <span className="font-semibold text-purple-900">Compaction</span>
      <span className="text-xs text-gray-500">{formatDate(compaction.timestamp)}</span>
      {compaction.tokensBefore !== undefined && (
        <span className="text-xs text-gray-500">
          {compaction.tokensBefore.toLocaleString()} tokens before compaction
        </span>
      )}
    </header>
    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-purple-800">
      Compacted summary
    </p>
    {compaction.summary ? (
      <div className="whitespace-pre-wrap break-words text-sm leading-6 text-gray-800">
        {compaction.summary}
      </div>
    ) : (
      <p className="text-sm text-gray-600">No summary was recorded.</p>
    )}
    {compaction.firstKeptEntryId && (
      <p className="mt-4 break-all text-xs text-gray-600">
        First retained entry ID: <span className="font-mono">{compaction.firstKeptEntryId}</span>
      </p>
    )}
    {compaction.retainedMessageIds ? (
      <details className="mt-4 rounded-lg border border-purple-200 bg-white">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-purple-900">
          Retained parsed messages ({compaction.retainedMessageIds.length})
        </summary>
        <div className="space-y-3 border-t border-purple-200 p-4">
          {compaction.retainedMessageIds.map((id) => {
            const message = messages.find((item) => item.id === id)
            return message ? (
              <MessageCard key={id} message={message} collapseClaudeContext={collapseClaudeContext} copied={copiedId === id} onCopy={onCopy} />
            ) : null
          })}
        </div>
      </details>
    ) : (
      <p className="mt-2 text-xs text-gray-600">
        Retained messages could not be reconstructed from the recorded entries.
      </p>
    )}
    {compaction.retainedEntries && (
      <details className="mt-4 rounded-lg border border-purple-200 bg-white">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-purple-900">
          Retained raw entries ({compaction.retainedEntries.length})
        </summary>
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words border-t border-purple-200 px-4 py-3 text-xs text-gray-800">
          {formatValue(compaction.retainedEntries)}
        </pre>
      </details>
    )}
    {compaction.systemMessage && (
      <details className="mt-4 rounded-lg border border-purple-200 bg-white">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-purple-900">
          Recorded system message
        </summary>
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words border-t border-purple-200 px-4 py-3 text-xs text-gray-800">
          {compaction.systemMessage}
        </pre>
      </details>
    )}
  </article>
)

interface StatProps {
  label: string
  value: string
  monospace?: boolean
}

const Stat: React.FC<StatProps> = ({ label, value, monospace }) => (
  <div>
    <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</dt>
    <dd
      className={`mt-1 break-words font-medium text-gray-900 ${monospace ? 'font-mono text-xs' : ''}`}
    >
      {value}
    </dd>
  </div>
)

interface MessageCardProps {
  message: Message
  collapseClaudeContext: boolean
  copied: boolean
  onCopy: (text: string, id: string) => void
}

const MessageCard: React.FC<MessageCardProps> = ({ message, collapseClaudeContext, copied, onCopy }) => {
  const isUser = message.role === 'user'
  const copyText = [
    message.content,
    message.reasoning ? `Reasoning:\n${message.reasoning}` : '',
    ...(message.toolCalls || []).map((call) => {
      return `${call.name}\n${formatValue(call.input)}\n${call.result || ''}`
    }),
  ]
    .filter(Boolean)
    .join('\n\n')

  return (
    <article
      className={`rounded-xl border p-5 shadow-sm ${
        isUser ? 'border-blue-200 bg-blue-50' : 'border-gray-200 bg-white'
      }`}
    >
      <header className="mb-4 flex items-start justify-between gap-4">
        <div className="flex items-center gap-2">
          {isUser ? (
            <User className="h-5 w-5 text-blue-700" />
          ) : (
            <MessageCircle className="h-5 w-5 text-purple-700" />
          )}
          <span className="font-semibold capitalize text-gray-900">{message.role}</span>
          <span className="text-xs text-gray-500">{formatDate(message.timestamp)}</span>
        </div>
        <button
          onClick={() => onCopy(copyText, message.id)}
          className="rounded p-2 text-gray-500 hover:bg-black/5 hover:text-gray-800"
          title="Copy message"
        >
          {copied ? (
            <Check className="h-4 w-4 text-green-600" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
        </button>
      </header>

      {message.reasoning && (
        <details className="mb-4 rounded-lg border border-amber-200 bg-amber-50">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium text-amber-900">
            <ChevronDown className="h-4 w-4" />
            Reasoning
          </summary>
          <pre className="overflow-x-auto whitespace-pre-wrap border-t border-amber-200 px-4 py-3 text-xs text-amber-950">
            {message.reasoning}
          </pre>
        </details>
      )}

      {message.content && (
        isUser ? (
          <UserMessageContent content={message.content} collapseClaudeContext={collapseClaudeContext} />
        ) : (
          <div className="markdown-content break-words text-sm leading-6 text-gray-800">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
          </div>
        )
      )}

      {message.toolCalls && message.toolCalls.length > 0 && (
        <details className="mt-5 rounded-lg border border-slate-200 bg-slate-50">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-slate-700">
            Tool calls ({message.toolCalls.length})
          </summary>
          <div className="space-y-3 border-t border-slate-200 p-4">
            {message.toolCalls.map((toolCall, index) => (
              <ToolCallDetails key={`${toolCall.id}:${index}`} toolCall={toolCall} />
            ))}
          </div>
        </details>
      )}

      {message.tokens && (
        <footer className="mt-4 text-xs text-gray-500">
          Tokens: {message.tokens.input?.toLocaleString() ?? 'unavailable'} uncached input · {message.tokens.output?.toLocaleString() ?? 'unavailable'} output
          {message.tokens.cacheWrite !== undefined && ` · ${message.tokens.cacheWrite.toLocaleString()} cache write`}
          {message.tokens.cacheRead !== undefined && ` · ${message.tokens.cacheRead.toLocaleString()} cache read`}
          {message.tokens.reasoning !== undefined && ` · ${message.tokens.reasoning.toLocaleString()} reasoning`}
        </footer>
      )}
    </article>
  )
}

const UserMessageContent: React.FC<{ content: string; collapseClaudeContext: boolean }> = ({
  content,
  collapseClaudeContext,
}) => {
  const blocks = collapseClaudeContext
    ? [...content.matchAll(/<(system-reminder|browser_instruction|local-command-caveat|command-name|command-message|command-args|local-command-stdout|local-command-stderr|ide_opened_file|task-notification)>([\s\S]*?)<\/\1>/g)]
    : []
  let offset = 0
  const parts: React.ReactNode[] = []

  for (const block of blocks) {
    const text = content.slice(offset, block.index)
    if (text.trim()) {
      parts.push(
        <div key={`text:${offset}`} className="whitespace-pre-wrap break-words text-sm leading-6 text-gray-800">
          {text}
        </div>,
      )
    }
    parts.push(
      <details key={`system:${block.index}`} className="my-2 rounded-lg border border-gray-200 bg-gray-50">
        <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-gray-500">
          {block[1] === 'system-reminder' || block[1] === 'browser_instruction' ? 'System prompt' : 'Claude context'} ({block[1]})
        </summary>
        <div className="markdown-content break-words border-t border-gray-200 px-3 py-2 text-sm leading-6 text-gray-700">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{block[2]}</ReactMarkdown>
        </div>
      </details>,
    )
    offset = block.index + block[0].length
  }
  const remaining = content.slice(offset)
  if (remaining.trim() || blocks.length === 0) {
    parts.push(
      <div key={`text:${offset}`} className="whitespace-pre-wrap break-words text-sm leading-6 text-gray-800">
        {remaining}
      </div>,
    )
  }
  return <>{parts}</>
}

const ToolCallDetails: React.FC<{ toolCall: ToolCall }> = ({ toolCall }) => (
  <details
    className={`rounded-lg border ${
      toolCall.isError ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-slate-50'
    }`}
  >
    <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm">
      <Terminal className={`h-4 w-4 ${toolCall.isError ? 'text-red-600' : 'text-slate-600'}`} />
      <span className="font-mono font-semibold text-gray-900">{toolCall.name}</span>
      <span className={`text-xs ${toolCall.isError ? 'text-red-700' : 'text-gray-500'}`}>
        {toolCall.isError ? 'failed' : toolCall.result !== undefined ? 'completed' : 'called'}
      </span>
    </summary>
    <div className="space-y-3 border-t border-slate-200 px-4 py-3">
      {toolCall.input !== undefined && (
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Input</p>
          <pre className="max-h-96 overflow-auto rounded bg-gray-900 p-3 text-xs text-gray-100">
            {formatValue(toolCall.input)}
          </pre>
        </div>
      )}
      {toolCall.result !== undefined && (
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Result</p>
          <pre className="max-h-[32rem] overflow-auto whitespace-pre-wrap rounded border border-slate-200 bg-white p-3 text-xs text-gray-800">
            {toolCall.result}
          </pre>
        </div>
      )}
    </div>
  </details>
)

function formatValue(value: unknown): string {
  if (typeof value === 'string') return value
  return JSON.stringify(value, null, 2)
}

function formatDuration(milliseconds: number): string {
  const totalMinutes = Math.max(0, Math.round(milliseconds / 60_000))
  if (totalMinutes < 60) return `${totalMinutes} min`
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return minutes > 0 ? `${hours} hr ${minutes} min` : `${hours} hr`
}
