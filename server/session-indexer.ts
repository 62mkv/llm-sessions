import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { createReadStream } from 'node:fs'

type Harness = 'claude-code' | 'openai-code' | 'github-copilot' | 'pi' | 'other'
type Role = 'user' | 'assistant'

interface IndexedMessage {
  id: string
  role: Role
  content: string
  timestamp: number
  tokens?: {
    input?: number
    output?: number
  }
}

interface IndexedSession {
  id: string
  title: string
  harness: Harness
  created: number
  updated: number
  messages: IndexedMessage[]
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
  failedFiles: number
  scannedRoots: string[]
  indexedAt: number
}

interface SourceFile {
  path: string
  harness: Harness
  format: 'claude-jsonl' | 'pi-jsonl' | 'copilot-jsonl' | 'codex-jsonl' | 'vscode-json'
}

const home = os.homedir()
const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
const localCacheMs = 15_000

let cachedResult: IndexedResult | null = null
let cachedAt = 0
let pendingResult: Promise<IndexedResult> | null = null

export async function indexLocalSessions(forceRefresh = false): Promise<IndexedResult> {
  if (!forceRefresh && cachedResult && Date.now() - cachedAt < localCacheMs) {
    return cachedResult
  }

  if (pendingResult) return pendingResult

  pendingResult = scanLocalSessions()
    .then((result) => {
      cachedResult = result
      cachedAt = Date.now()
      return result
    })
    .finally(() => {
      pendingResult = null
    })

  return pendingResult
}

async function scanLocalSessions(): Promise<IndexedResult> {
  const roots = await discoverRoots()
  const files: SourceFile[] = []

  for (const root of roots) {
    const found = await collectSourceFiles(root.path, root.harness, root.format, root.maxDepth)
    files.push(...found)
  }

  const uniqueFiles = Array.from(new Map(files.map((file) => [file.path, file])).values())
  const sessions: IndexedSession[] = []
  let failedFiles = 0

  await forEachConcurrent(uniqueFiles, 6, async (file) => {
    try {
      const parsed = await parseSourceFile(file)
      if (parsed && parsed.messages.length > 0) sessions.push(parsed)
    } catch {
      failedFiles += 1
    }
  })

  sessions.sort((a, b) => b.updated - a.updated)

  return {
    sessions,
    scannedFiles: uniqueFiles.length,
    failedFiles,
    scannedRoots: roots.filter((root) => root.exists).map((root) => root.path),
    indexedAt: Date.now(),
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
      files.push({ path: fullPath, harness, format })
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

async function parseSourceFile(source: SourceFile): Promise<IndexedSession | null> {
  if (source.format === 'vscode-json') return parseVsCodeChat(source)
  return parseJsonLines(source)
}

async function parseJsonLines(source: SourceFile): Promise<IndexedSession | null> {
  const messages: IndexedMessage[] = []
  const input = createReadStream(source.path, { encoding: 'utf8' })
  const lines = readline.createInterface({ input, crlfDelay: Infinity })
  const messageById = new Map<string, IndexedMessage>()
  let id = path.parse(source.path).name
  let title = ''
  let created = 0
  let updated = 0
  let cwd = ''
  let model = ''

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
        if (!role || !content) continue

        const messageId = stringValue(message.id) || stringValue(record.uuid) || `${id}:${messages.length}`
        const usage = asObject(message.usage)
        addMessage(messages, messageById, {
          id: messageId,
          role,
          content,
          timestamp: timestamp || created,
          tokens: role === 'assistant' ? {
            input: numberValue(usage.input_tokens),
            output: numberValue(usage.output_tokens),
          } : undefined,
        })
        model ||= stringValue(message.model)
      } else if (source.format === 'pi-jsonl') {
        if (record.type === 'session') {
          id = stringValue(record.id) || id
          cwd ||= stringValue(record.cwd)
        }
        if (record.type === 'session_info') title = stringValue(record.name) || title
        if (record.type !== 'message') continue

        const message = asObject(record.message)
        const role = message.role === 'user' || message.role === 'assistant' ? message.role : null
        const content = extractText(message.content)
        if (!role || !content) continue

        const usage = asObject(message.usage)
        const messageId = stringValue(record.id) || `${id}:${messages.length}`
        addMessage(messages, messageById, {
          id: messageId,
          role,
          content,
          timestamp: parseTimestamp(message.timestamp) || timestamp || created,
          tokens: role === 'assistant' ? {
            input: numberValue(usage.input),
            output: numberValue(usage.output),
          } : undefined,
        })
        model ||= stringValue(message.model)
      } else if (source.format === 'copilot-jsonl') {
        const data = asObject(record.data)
        if (record.type === 'session.start') {
          const context = asObject(data.context)
          id = stringValue(data.sessionId) || id
          cwd ||= stringValue(context.cwd)
          model ||= stringValue(data.selectedModel)
        }
        if (record.type !== 'user.message' && record.type !== 'assistant.message') continue

        const role: Role = record.type === 'user.message' ? 'user' : 'assistant'
        const content = stringValue(data.content)
        if (!content) continue

        const messageId = stringValue(data.messageId) || stringValue(record.id) || `${id}:${messages.length}`
        addMessage(messages, messageById, {
          id: messageId,
          role,
          content,
          timestamp: timestamp || created,
        })
        model ||= stringValue(data.model)
      } else if (source.format === 'codex-jsonl') {
        if (record.type === 'session_meta') {
          const payload = asObject(record.payload)
          id = stringValue(payload.id) || id
          cwd ||= stringValue(payload.cwd)
        }
        if (record.type !== 'response_item') continue

        const payload = asObject(record.payload)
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

  return buildSession(source, id, title, cwd, model, messages, created, updated)
}

async function parseVsCodeChat(source: SourceFile): Promise<IndexedSession | null> {
  const data = JSON.parse(await fs.readFile(source.path, 'utf8')) as Record<string, unknown>
  const id = stringValue(data.sessionId) || path.parse(source.path).name
  const requests = Array.isArray(data.requests) ? data.requests : []
  const messages: IndexedMessage[] = []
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

    const responseText = extractVsCodeResponse(request)
    if (responseText) {
      messages.push({
        id: `${stringValue(request.responseId) || requestId}:assistant`,
        role: 'assistant',
        content: responseText,
        timestamp: timestamp || 0,
      })
    }

    created ||= timestamp
    updated = Math.max(updated, timestamp)
    model ||= stringValue(request.modelId)
  }

  return buildSession(source, id, stringValue(data.customTitle), '', model, messages, created, updated)
}

function extractVsCodeResponse(request: Record<string, unknown>): string {
  const result = asObject(request.result)
  const metadata = asObject(result.metadata)
  const rounds = Array.isArray(metadata.toolCallRounds) ? metadata.toolCallRounds : []
  const roundText = rounds
    .map((round) => stringValue(asObject(round).response))
    .filter(Boolean)
    .join('\n\n')
  if (roundText) return roundText

  const response = Array.isArray(request.response) ? request.response : []
  return response
    .map((part) => {
      const item = asObject(part)
      return stringValue(item.value) || stringValue(item.text) || stringValue(item.content)
    })
    .filter(Boolean)
    .join('\n\n')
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
        if (object.type === 'thinking' || object.type === 'toolCall' || object.type === 'tool_use') return ''
        return stringValue(object.text) || stringValue(object.content)
      })
      .filter(Boolean)
      .join('\n')
      .trim()
  }
  return ''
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
