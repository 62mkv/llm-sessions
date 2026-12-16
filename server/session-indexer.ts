import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { createReadStream, existsSync, readdirSync } from 'node:fs'
import type { Dirent } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

type Harness = 'claude-code' | 'openai-code' | 'github-copilot' | 'pi' | 'other'
type Role = 'user' | 'assistant'

interface IndexedMessage {
  id: string
  role: Role
  content: string
  timestamp: number
  reasoning?: string
  toolCalls?: IndexedToolCall[]
  tokens?: {
    input?: number
    output?: number
  }
}

interface IndexedToolCall {
  id: string
  name: string
  input?: unknown
  result?: string
  isError?: boolean
}

interface IndexedCompaction {
  id: string
  timestamp: number
  summary: string
  firstKeptEntryId?: string
  retainedMessageIds?: string[]
  retainedEntries?: Record<string, unknown>[]
  tokensBefore?: number
  systemMessage?: string
}

interface IndexedSession {
  id: string
  title: string
  harness: Harness
  created: number
  updated: number
  messages: IndexedMessage[]
  compactions?: IndexedCompaction[]
  metadata: {
    model?: string
    tags: string[]
    notes: string
    cwd?: string
    sourcePath: string
    readOnly: true
  }
}

interface IndexedResult {
  sessions: IndexedSession[]
  scannedFiles: number
  fetchedFiles: number
  failedFiles: number
  scannedRoots: string[]
  indexedAt: number
  elapsedMs: number
}

interface SourceFile {
  path: string
  harness: Harness
  format: 'claude-jsonl' | 'pi-jsonl' | 'copilot-jsonl' | 'codex-jsonl' | 'vscode-json'
  cwd?: string
  revision: string
}

const home = os.homedir()
const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming')

let pendingResult: Promise<IndexedResult> | null = null
let agentSessionTitleCache: Array<{ title: string; created: number }> | null = null
let sessionCache = new Map<
  string,
  {
    revision: string
    refreshedAt: number
    session: IndexedSession
  }
>()

export async function indexLocalSessions(forceRefresh = false): Promise<IndexedResult> {
  if (pendingResult) return pendingResult

  pendingResult = scanLocalSessions(forceRefresh)
    .then((result) => result)
    .finally(() => {
      pendingResult = null
    })

  return pendingResult
}

async function scanLocalSessions(forceRefresh = false): Promise<IndexedResult> {
  const startedAt = Date.now()
  if (forceRefresh) agentSessionTitleCache = null
  loadAgentSessionTitles()
  const roots = await discoverRoots()
  const files: SourceFile[] = []

  for (const root of roots) {
    const found = await collectSourceFiles(root.path, root.harness, root.format, root.maxDepth)
    files.push(...found)
  }

  const uniqueFiles = Array.from(new Map(files.map((file) => [file.path, file])).values())
  const sessions: IndexedSession[] = []
  let failedFiles = 0
  let fetchedFiles = 0
  const foundPaths = new Set(uniqueFiles.map((file) => file.path))

  await forEachConcurrent(uniqueFiles, 6, async (file) => {
    const cached = sessionCache.get(file.path)
    if (cached?.revision === file.revision) {
      sessions.push(cached.session)
      return
    }

    try {
      const parsed = await parseSourceFile(file)
      if (parsed && parsed.messages.length > 0) {
        fetchedFiles += 1
        sessions.push(parsed)
        sessionCache.set(file.path, {
          revision: file.revision,
          refreshedAt: Date.now(),
          session: parsed,
        })
      } else {
        sessionCache.delete(file.path)
      }
    } catch {
      failedFiles += 1
      sessionCache.delete(file.path)
    }
  })

  for (const cachedPath of sessionCache.keys()) {
    if (!foundPaths.has(cachedPath)) sessionCache.delete(cachedPath)
  }

  sessions.sort((a, b) => b.updated - a.updated)

  return {
    sessions,
    scannedFiles: uniqueFiles.length,
    fetchedFiles,
    failedFiles,
    scannedRoots: roots.filter((root) => root.exists).map((root) => root.path),
    indexedAt: Date.now(),
    elapsedMs: Date.now() - startedAt,
  }
}

interface DiscoveryRoot {
  path: string
  harness: Harness
  format: SourceFile['format']
  maxDepth: number
  exists: boolean
}

async function discoverRoots(): Promise<DiscoveryRoot[]> {
  const candidates: Omit<DiscoveryRoot, 'exists'>[] = [
    {
      path: path.join(home, '.claude', 'projects'),
      harness: 'claude-code',
      format: 'claude-jsonl',
      maxDepth: 4,
    },
    {
      path: path.join(home, '.pi', 'agent', 'sessions'),
      harness: 'pi',
      format: 'pi-jsonl',
      maxDepth: 4,
    },
    {
      path: path.join(home, '.copilot', 'session-state'),
      harness: 'github-copilot',
      format: 'copilot-jsonl',
      maxDepth: 3,
    },
    {
      path: path.join(home, '.codex', 'sessions'),
      harness: 'openai-code',
      format: 'codex-jsonl',
      maxDepth: 5,
    },
  ]

  for (const profilePath of editorUserRoots()) {
    candidates.push(
      {
        path: path.join(profilePath, 'workspaceStorage'),
        harness: 'github-copilot',
        format: 'vscode-json',
        maxDepth: 3,
      },
      {
        path: path.join(profilePath, 'globalStorage', 'emptyWindowChatSessions'),
        harness: 'github-copilot',
        format: 'vscode-json',
        maxDepth: 2,
      }
    )
  }

  return Promise.all(
    candidates.map(async (candidate) => ({
      ...candidate,
      exists: await pathExists(candidate.path),
    }))
  )
}

function editorUserRoots(): string[] {
  const roots = [
    path.join(appData, 'Code', 'User'),
    path.join(appData, 'Code - Insiders', 'User'),
    path.join(appData, 'VSCodium', 'User'),
    path.join(appData, 'Cursor', 'User'),
    path.join(appData, 'Windsurf', 'User'),
    path.join(home, 'Library', 'Application Support', 'Code', 'User'),
    path.join(home, 'Library', 'Application Support', 'Cursor', 'User'),
    path.join(home, '.config', 'Code', 'User'),
    path.join(home, '.config', 'VSCodium', 'User'),
  ]

  return Array.from(new Set(roots.map((root) => path.resolve(root))))
}

async function readVsCodeWorkspaceCwd(workspaceStorageDirectory: string): Promise<string | undefined> {
  try {
    const data = JSON.parse(
      await fs.readFile(path.join(workspaceStorageDirectory, 'workspace.json'), 'utf8')
    ) as Record<string, unknown>
    const folder = stringValue(data.folder)
    if (!folder) return undefined
    return decodeFileUri(folder)
  } catch {
    return undefined
  }
}

function decodeFileUri(value: string): string {
  try {
    const url = new URL(value)
    if (url.protocol !== 'file:') return value
    let decoded = decodeURIComponent(url.pathname)
    if (/^\/[A-Za-z]:\//.test(decoded)) decoded = decoded.slice(1)
    return decoded.replace(/\//g, path.sep)
  } catch {
    return value
  }
}

function loadAgentSessionTitles(): void {
  if (agentSessionTitleCache) return
  agentSessionTitleCache = []

  for (const root of editorUserRoots()) {
    const workspaceStorage = path.join(root, 'workspaceStorage')
    if (!existsSync(workspaceStorage)) continue

    let entries: Dirent[]
    try {
      entries = readdirSync(workspaceStorage, { withFileTypes: true })
    } catch {
      continue
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const databasePath = path.join(workspaceStorage, entry.name, 'state.vscdb')
      if (!existsSync(databasePath)) continue

      try {
        const database = new DatabaseSync(databasePath, { readOnly: true })
        const row = database.prepare(
          "SELECT value FROM ItemTable WHERE key = 'agentSessions.model.cache'"
        ).get() as { value?: string } | undefined
        database.close()
        if (!row?.value) continue

        const sessions = JSON.parse(row.value) as Array<{
          label?: string
          timing?: { created?: number }
        }>
        for (const session of sessions) {
          if (session.label && Number.isFinite(session.timing?.created)) {
            agentSessionTitleCache!.push({
              title: session.label,
              created: session.timing!.created!,
            })
          }
        }
      } catch {
        // State databases may be locked or use unsupported SQLite features.
      }
    }
  }
}

function findAgentSessionTitle(created: number): string {
  if (!created || !agentSessionTitleCache) return ''
  let nearest: { title: string; created: number } | undefined
  let nearestDistance = Infinity

  for (const session of agentSessionTitleCache) {
    const distance = Math.abs(session.created - created)
    if (distance < nearestDistance) {
      nearest = session
      nearestDistance = distance
    }
  }

  return nearestDistance <= 5 * 60 * 1000 ? nearest?.title || '' : ''
}

async function readCopilotWorkspaceTitle(sessionDirectory: string): Promise<string> {
  try {
    const yaml = await fs.readFile(path.join(sessionDirectory, 'workspace.yaml'), 'utf8')
    const nameLine = yaml
      .split(/\r?\n/)
      .find((line) => /^name\s*:/i.test(line))
    if (!nameLine) return ''

    let value = nameLine.replace(/^name\s*:\s*/i, '').trim()
    if (
      value.startsWith('"') &&
      value.endsWith('"')
    ) {
      try {
        value = JSON.parse(value)
      } catch {
        value = value.slice(1, -1).replace(/\\r/g, '\r').replace(/\\n/g, '\n')
      }
    } else if (value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1).replace(/''/g, "'")
    }
    return value.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim()
  } catch {
    return ''
  }
}

async function collectSourceFiles(
  root: string,
  harness: Harness,
  format: SourceFile['format'],
  maxDepth: number
): Promise<SourceFile[]> {
  const files: SourceFile[] = []

  async function walk(directory: string, depth: number): Promise<void> {
    if (depth > maxDepth) return

    let entries
    try {
      entries = await fs.readdir(directory, { withFileTypes: true })
    } catch {
      return
    }

    await forEachConcurrent(entries, 8, async (entry) => {
      if (entry.isSymbolicLink()) return

      const fullPath = path.join(directory, entry.name)
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git') return
        await walk(fullPath, depth + 1)
        return
      }

      if (!entry.isFile() || !isSourceFile(fullPath, directory, format)) return
      const cwd = format === 'vscode-json'
        ? await readVsCodeWorkspaceCwd(path.dirname(path.dirname(fullPath)))
        : undefined
      try {
        const [fileStat, directoryStat] = await Promise.all([
          fs.stat(fullPath),
          fs.stat(directory),
        ])
        const revision = [
          fileStat.mtimeMs,
          fileStat.size,
          directoryStat.mtimeMs,
        ].join(':')
        files.push({ path: fullPath, harness, format, cwd, revision })
      } catch {
        // Skip files that disappear or become unreadable while walking.
      }
    })
  }

  await walk(root, 0)
  return files
}

function isSourceFile(fullPath: string, directory: string, format: SourceFile['format']): boolean {
  const extension = path.extname(fullPath).toLowerCase()
  if (format === 'vscode-json') {
    return extension === '.json' && /(^|[/\\])(?:chatSessions|emptyWindowChatSessions)$/i.test(directory)
  }

  if (format === 'copilot-jsonl') return path.basename(fullPath) === 'events.jsonl'
  return extension === '.jsonl'
}

export async function parseSourceFile(source: SourceFile): Promise<IndexedSession | null> {
  if (source.format === 'vscode-json') return parseVsCodeChat(source)
  return parseJsonLines(source)
}

async function parseJsonLines(source: SourceFile): Promise<IndexedSession | null> {
  const messages: IndexedMessage[] = []
  const compactions: IndexedCompaction[] = []
  const piParents = new Map<string, string>()
  const piEntries = new Map<string, Record<string, unknown>>()
  const compactionParents = new Map<string, string>()
  const input = createReadStream(source.path, { encoding: 'utf8' })
  const lines = readline.createInterface({ input, crlfDelay: Infinity })
  const messageById = new Map<string, IndexedMessage>()
  const toolCallsById = new Map<string, IndexedToolCall>()
  let id = path.parse(source.path).name
  let title = ''
  let created = 0
  let updated = 0
  let cwd = ''
  let model = ''
  let copilotInputTokens = 0
  let copilotOutputTokens = 0

  try {
    for await (const line of lines) {
      if (!line.trim()) continue

      let record: Record<string, unknown>
      try {
        record = JSON.parse(line) as Record<string, unknown>
      } catch {
        continue
      }

      const timestamp = parseTimestamp(record.timestamp)
      if (timestamp) {
        created ||= timestamp
        updated = Math.max(updated, timestamp)
      }

      if (source.format === 'claude-jsonl') {
        if (record.isSidechain === true) continue
        cwd ||= stringValue(record.cwd)
        id = stringValue(record.sessionId) || id

        const message = asObject(record.message)
        const role = message.role === 'user' || message.role === 'assistant' ? message.role : null
        const content = extractText(message.content)
        const reasoning = extractReasoning(message.content)
        const toolCalls = role === 'assistant' ? extractToolCalls(message.content) : []
        attachToolResults(message.content, toolCallsById)
        if (!role || (!content && !reasoning && toolCalls.length === 0)) continue

        const messageId = stringValue(message.id) || stringValue(record.uuid) || `${id}:${messages.length}`
        const usage = asObject(message.usage)
        addMessage(messages, messageById, {
          id: messageId,
          role,
          content,
          timestamp: timestamp || created,
          reasoning: reasoning || undefined,
          toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
          tokens: role === 'assistant' ? {
            input: numberValue(usage.input_tokens),
            output: numberValue(usage.output_tokens),
          } : undefined,
        })
        for (const toolCall of toolCalls) toolCallsById.set(toolCall.id, toolCall)
        model ||= stringValue(message.model)
      } else if (source.format === 'pi-jsonl') {
        const entryId = stringValue(record.id)
        if (entryId) {
          piParents.set(entryId, stringValue(record.parentId))
          piEntries.set(entryId, record)
        }
        if (record.type === 'session') {
          id = stringValue(record.id) || id
          cwd ||= stringValue(record.cwd)
        }
        if (record.type === 'session_info') title = stringValue(record.name) || title
        if (record.type === 'compaction') {
          const compaction: IndexedCompaction = {
            id: stringValue(record.id) || `${id}:compaction:${compactions.length}`,
            timestamp: timestamp || created,
            summary: stringValue(record.summary),
            firstKeptEntryId: stringValue(record.firstKeptEntryId) || undefined,
            tokensBefore: numberValue(record.tokensBefore),
            systemMessage: stringValue(asObject(record.systemMessage).content) || undefined,
          }
          compactions.push(compaction)
          compactionParents.set(compaction.id, stringValue(record.parentId))
          continue
        }
        if (record.type !== 'message') continue

        const message = asObject(record.message)
        if (message.role === 'toolResult') {
          attachToolResult(
            toolCallsById,
            stringValue(message.toolCallId),
            extractText(message.content),
            message.isError === true
          )
          continue
        }
        const role = message.role === 'user' || message.role === 'assistant' ? message.role : null
        const content = extractText(message.content)
        const reasoning = extractReasoning(message.content)
        const toolCalls = role === 'assistant' ? extractToolCalls(message.content) : []
        if (!role || (!content && !reasoning && toolCalls.length === 0)) continue

        const usage = asObject(message.usage)
        const messageId = stringValue(record.id) || `${id}:${messages.length}`
        addMessage(messages, messageById, {
          id: messageId,
          role,
          content,
          timestamp: parseTimestamp(message.timestamp) || timestamp || created,
          reasoning: reasoning || undefined,
          toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
          tokens: role === 'assistant' ? {
            input: numberValue(usage.input),
            output: numberValue(usage.output),
          } : undefined,
        })
        for (const toolCall of toolCalls) toolCallsById.set(toolCall.id, toolCall)
        model ||= stringValue(message.model)
      } else if (source.format === 'copilot-jsonl') {
        const data = asObject(record.data)
        if (record.type === 'session.start') {
          const context = asObject(data.context)
          id = stringValue(data.sessionId) || id
          cwd ||= stringValue(context.cwd)
          model ||= stringValue(data.selectedModel)
        }
        if (record.type === 'session.usage_record') {
          const usage = asObject(data.usage)
          const copilotUsage = asObject(usage.copilotUsage)
          const tokenDetails = Array.isArray(copilotUsage.tokenDetails)
            ? copilotUsage.tokenDetails
            : []
          const detailedInput = tokenDetails.reduce((total, value) => {
            const detail = asObject(value)
            return detail.tokenType === 'input'
              ? total + numberValue(detail.tokenCount)
              : total
          }, 0)
          const cacheRead = numberValue(usage.cacheReadTokens)
          const cacheWrite = numberValue(usage.cacheWriteTokens)
          const fallbackInput =
            (numberValue(usage.inputTokens) || numberValue(usage.input_tokens)) -
            cacheRead -
            cacheWrite
          const input = detailedInput > 0 ? detailedInput : Math.max(0, fallbackInput)
          const output =
            numberValue(usage.outputTokens) ||
            numberValue(usage.output_tokens)
          copilotInputTokens += input
          copilotOutputTokens += output
          model ||= stringValue(usage.model)
        }
        if (!title) {
          title =
            stringValue(data.title) ||
            stringValue(data.summary) ||
            stringValue(data.customTitle) ||
            stringValue(data.sessionTitle)
        }
        if (record.type === 'tool.execution_complete') {
          attachToolResult(
            toolCallsById,
            stringValue(data.toolCallId),
            toolResultText(data.result),
            data.success !== true
          )
          continue
        }
        if (record.type !== 'user.message' && record.type !== 'assistant.message') continue

        const role: Role = record.type === 'user.message' ? 'user' : 'assistant'
        const content = stringValue(data.content)
        const reasoning = stringValue(data.reasoningText)
        const toolCalls = role === 'assistant'
          ? extractCopilotToolCalls(Array.isArray(data.toolRequests) ? data.toolRequests : [])
          : []
        if (!content && !reasoning && toolCalls.length === 0) continue

        const messageId = stringValue(data.messageId) || stringValue(record.id) || `${id}:${messages.length}`
        addMessage(messages, messageById, {
          id: messageId,
          role,
          content,
          timestamp: timestamp || created,
          reasoning: reasoning || undefined,
          toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
        })
        for (const toolCall of toolCalls) toolCallsById.set(toolCall.id, toolCall)
        model ||= stringValue(data.model)
      } else if (source.format === 'codex-jsonl') {
        if (record.type === 'session_meta') {
          const payload = asObject(record.payload)
          id = stringValue(payload.id) || id
          cwd ||= stringValue(payload.cwd)
        }
        if (record.type === 'event_msg') continue
        if (record.type !== 'response_item') continue

        const payload = asObject(record.payload)
        if (payload.type === 'function_call') {
          const call = toToolCall(
            stringValue(payload.call_id),
            stringValue(payload.name),
            parseJsonValue(payload.arguments)
          )
          toolCallsById.set(call.id, call)
          addMessage(messages, messageById, {
            id: stringValue(payload.id) || call.id,
            role: 'assistant',
            content: '',
            timestamp: timestamp || created,
            toolCalls: [call],
          })
          continue
        }
        if (payload.type === 'function_call_output') {
          attachToolResult(
            toolCallsById,
            stringValue(payload.call_id),
            stringValue(payload.output),
            false
          )
          continue
        }
        const role = payload.role === 'user' || payload.role === 'assistant' ? payload.role : null
        const content = extractText(payload.content)
        if (!role || !content) continue

        addMessage(messages, messageById, {
          id: stringValue(payload.id) || `${id}:${messages.length}`,
          role,
          content,
          timestamp: timestamp || created,
        })
      }
    }
  } finally {
    lines.close()
    input.destroy()
  }

  if (source.format === 'copilot-jsonl') {
    const hostTitle = findAgentSessionTitle(created)
    if (hostTitle) title = hostTitle

    const workspaceTitle = await readCopilotWorkspaceTitle(path.dirname(source.path))
    if (!hostTitle && workspaceTitle) title = workspaceTitle
  }

  for (const compaction of compactions) {
    const retained: string[] = []
    const retainedEntries: Record<string, unknown>[] = []
    const visited = new Set<string>()
    let entryId = compactionParents.get(compaction.id) || ''
    while (entryId && !visited.has(entryId)) {
      visited.add(entryId)
      const entry = piEntries.get(entryId)
      if (!entry) break
      retainedEntries.push(entry)
      if (messageById.has(entryId)) retained.push(entryId)
      if (entryId === compaction.firstKeptEntryId) {
        compaction.retainedMessageIds = retained.reverse()
        compaction.retainedEntries = retainedEntries.reverse()
        break
      }
      entryId = piParents.get(entryId) || ''
    }
  }

  if (source.format === 'copilot-jsonl' && (copilotInputTokens > 0 || copilotOutputTokens > 0)) {
    const assistantMessage = [...messages].reverse().find((message) => message.role === 'assistant')
    if (assistantMessage) {
      assistantMessage.tokens = {
        input: copilotInputTokens,
        output: copilotOutputTokens,
      }
    }
  }

  const session = buildSession(source, id, title, cwd, model, messages, created, updated)
  if (session && compactions.length > 0) session.compactions = compactions
  return session
}

async function parseVsCodeChat(source: SourceFile): Promise<IndexedSession | null> {
  const data = JSON.parse(await fs.readFile(source.path, 'utf8')) as Record<string, unknown>
  const id = stringValue(data.sessionId) || path.parse(source.path).name
  const requests = Array.isArray(data.requests) ? data.requests : []
  const messages: IndexedMessage[] = []
  const toolCallsById = new Map<string, IndexedToolCall>()
  let created = parseTimestamp(data.creationDate)
  let updated = parseTimestamp(data.lastMessageDate)
  let model = ''

  for (const [index, requestValue] of requests.entries()) {
    const request = asObject(requestValue)
    const requestId = stringValue(request.requestId) || `${id}:request:${index}`
    const requestMessage = asObject(request.message)
    const userContent = stringValue(requestMessage.text) || extractText(requestMessage.parts)
    const timestamp = parseTimestamp(request.timestamp) || created
    if (userContent) {
      messages.push({
        id: `${requestId}:user`,
        role: 'user',
        content: userContent,
        timestamp: timestamp || 0,
      })
    }

    const response = extractVsCodeResponse(request)
    if (response.content || response.toolCalls.length > 0) {
      messages.push({
        id: `${stringValue(request.responseId) || requestId}:assistant`,
        role: 'assistant',
        content: response.content,
        timestamp: timestamp || 0,
        toolCalls: response.toolCalls.length > 0 ? response.toolCalls : undefined,
      })
      for (const toolCall of response.toolCalls) toolCallsById.set(toolCall.id, toolCall)
    }

    created ||= timestamp
    updated = Math.max(updated, timestamp)
    model ||= stringValue(request.modelId)
  }

  return buildSession(
    source,
    id,
    stringValue(data.customTitle),
    source.cwd || '',
    model,
    messages,
    created,
    updated
  )
}

function extractVsCodeResponse(request: Record<string, unknown>): {
  content: string
  toolCalls: IndexedToolCall[]
} {
  const result = asObject(request.result)
  const metadata = asObject(result.metadata)
  const rounds = Array.isArray(metadata.toolCallRounds) ? metadata.toolCallRounds : []
  const roundText: string[] = []
  const toolCalls: IndexedToolCall[] = []
  for (const roundValue of rounds) {
    const round = asObject(roundValue)
    const response = stringValue(round.response)
    if (response) roundText.push(response)
    const calls = Array.isArray(round.toolCalls) ? round.toolCalls : []
    for (const [index, callValue] of calls.entries()) {
      const call = asObject(callValue)
      toolCalls.push(toToolCall(
        stringValue(call.id) || stringValue(call.toolCallId) || `${stringValue(request.requestId)}:${index}`,
        stringValue(call.name) || stringValue(call.toolName) || 'Tool',
        call.arguments ?? call.input
      ))
    }
  }
  if (roundText.length > 0 || toolCalls.length > 0) {
    return { content: roundText.join('\n\n'), toolCalls }
  }

  const response = Array.isArray(request.response) ? request.response : []
  return {
    content: response
      .map((part) => {
        const item = asObject(part)
        return stringValue(item.value) || stringValue(item.text) || stringValue(item.content)
      })
      .filter(Boolean)
      .join('\n\n'),
    toolCalls,
  }
}

function buildSession(
  source: SourceFile,
  id: string,
  explicitTitle: string,
  cwd: string,
  model: string,
  messages: IndexedMessage[],
  created: number,
  updated: number
): IndexedSession | null {
  messages.sort((a, b) => a.timestamp - b.timestamp)
  if (messages.length === 0) return null

  const firstUser = messages.find((message) => message.role === 'user')
  const firstMessage = firstUser || messages[0]
  const createdAt = created || firstMessage.timestamp || 0
  const updatedAt = updated || messages[messages.length - 1].timestamp || createdAt
  const tags = cwd ? [path.basename(cwd.replace(/[\\/]$/, ''))] : []

  return {
    id: `${source.harness}:${id}`,
    title: titleFrom(explicitTitle || firstUser?.content || path.parse(source.path).name),
    harness: source.harness,
    created: createdAt,
    updated: Math.max(createdAt, updatedAt),
    messages,
    metadata: {
      model: model || undefined,
      tags,
      notes: `Indexed read-only from ${source.path}`,
      cwd: cwd || undefined,
      sourcePath: source.path,
      readOnly: true,
    },
  }
}

function addMessage(
  messages: IndexedMessage[],
  messageById: Map<string, IndexedMessage>,
  message: IndexedMessage
): void {
  const existing = messageById.get(message.id)
  if (existing && existing.role === message.role) {
    if (message.content && !existing.content.endsWith(message.content)) {
      existing.content += `${existing.content ? '\n' : ''}${message.content}`
    }
    existing.timestamp = Math.max(existing.timestamp, message.timestamp)
    existing.tokens = message.tokens || existing.tokens
    existing.reasoning = message.reasoning
      ? [existing.reasoning, message.reasoning].filter(Boolean).join('\n')
      : existing.reasoning
    existing.toolCalls = [...(existing.toolCalls || []), ...(message.toolCalls || [])]
    return
  }

  messageById.set(message.id, message)
  messages.push(message)
}

function extractText(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        if (typeof part === 'string') return part
        const object = asObject(part)
        if (
          object.type === 'thinking' ||
          object.type === 'toolCall' ||
          object.type === 'tool_use' ||
          object.type === 'tool_result'
        ) return ''
        return stringValue(object.text) || stringValue(object.content)
      })
      .filter(Boolean)
      .join('\n')
      .trim()
  }
  return ''
}

function extractReasoning(value: unknown): string {
  if (!Array.isArray(value)) return ''
  return value
    .map((part) => {
      const item = asObject(part)
      return item.type === 'thinking'
        ? stringValue(item.thinking) || stringValue(item.text)
        : ''
    })
    .filter(Boolean)
    .join('\n')
}

function extractToolCalls(value: unknown): IndexedToolCall[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((part) => {
    const item = asObject(part)
    if (item.type === 'toolCall') {
      return [toToolCall(stringValue(item.id), stringValue(item.name), item.arguments)]
    }
    if (item.type === 'tool_use') {
      return [toToolCall(stringValue(item.id), stringValue(item.name), item.input)]
    }
    return []
  })
}

function extractCopilotToolCalls(requests: unknown[]): IndexedToolCall[] {
  return requests.map((value) => {
    const request = asObject(value)
    return toToolCall(
      stringValue(request.toolCallId),
      stringValue(request.name),
      request.arguments
    )
  })
}

function attachToolResults(
  value: unknown,
  toolCallsById: Map<string, IndexedToolCall>
): void {
  if (!Array.isArray(value)) return
  for (const part of value) {
    const item = asObject(part)
    if (item.type !== 'tool_result') continue
    attachToolResult(
      toolCallsById,
      stringValue(item.tool_use_id),
      extractText(item.content),
      item.is_error === true
    )
  }
}

function attachToolResult(
  toolCallsById: Map<string, IndexedToolCall>,
  id: string,
  result: string,
  isError: boolean
): void {
  const call = toolCallsById.get(id)
  if (!call) return
  call.result = result
  call.isError = isError
}

function toolResultText(value: unknown): string {
  if (typeof value === 'string') return value
  const result = asObject(value)
  return stringValue(result.content) || stringValue(result.detailedContent) || JSON.stringify(value, null, 2)
}

function parseJsonValue(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

function toToolCall(id: string, name: string, input: unknown): IndexedToolCall {
  return {
    id: id || `${name}:${Date.now()}:${Math.random()}`,
    name: name || 'Tool',
    input,
  }
}

function titleFrom(value: string): string {
  const compact = value.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  return compact.length > 90 ? `${compact.slice(0, 87)}...` : compact || 'Untitled session'
}

function parseTimestamp(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value !== 'string') return 0
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

async function pathExists(candidate: string): Promise<boolean> {
  try {
    await fs.access(candidate, fs.constants.R_OK)
    return true
  } catch {
    return false
  }
}

async function forEachConcurrent<T>(
  values: T[],
  concurrency: number,
  action: (value: T) => Promise<void>
): Promise<void> {
  let index = 0
  const workers = Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (index < values.length) {
      const current = index
      index += 1
      await action(values[current])
    }
  })
  await Promise.all(workers)
}
