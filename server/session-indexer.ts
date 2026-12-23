import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { createReadStream, existsSync, readdirSync } from 'node:fs'
import type { Dirent } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

type Harness =
  | 'claude-code'
  | 'claude-desktop'
  | 'codex'
  | 'github-copilot'
  | 'pi'
  | 'opencode'
  | 'other'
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
    reasoning?: number
    cacheRead?: number
    cacheWrite?: number
  }
}

interface IndexedToolCall {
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
    projectPaths?: string[]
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
  format:
    | 'claude-jsonl'
    | 'claude-desktop-json'
    | 'pi-jsonl'
    | 'copilot-jsonl'
    | 'codex-jsonl'
    | 'vscode-json'
    | 'opencode-json'
    | 'opencode-db'
  cwd?: string
  revision: string
}

const home = os.homedir()
const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
const openCodeData = path.join(
  process.env.XDG_DATA_HOME || path.join(home, '.local', 'share'),
  'opencode'
)

let pendingResult: Promise<IndexedResult> | null = null
let agentSessionTitleCache: Array<{ title: string; created: number }> | null = null
const openCodeDbCache = new Map<string, { revision: string; sessions: IndexedSession[] }>()
let sessionCache = new Map<
  string,
  {
    revision: string
    refreshedAt: number
    session: IndexedSession
  }
>()

export async function indexLocalSessions(forceRefresh = false): Promise<IndexedResult> {
  if (pendingResult) {
    return forceRefresh ? pendingResult.then(() => indexLocalSessions(true)) : pendingResult
  }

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
    if (root.format === 'opencode-db') continue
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

  let scannedDatabases = 0
  for (const root of roots) {
    if (root.format !== 'opencode-db' || !root.exists) continue
    scannedDatabases += 1
    try {
      const databaseSessions = await readOpenCodeDatabase(root.path)
      sessions.push(...databaseSessions.sessions)
      if (databaseSessions.fetched) fetchedFiles += 1
    } catch {
      failedFiles += 1
      openCodeDbCache.delete(root.path)
    }
  }

  sessions.sort((a, b) => b.updated - a.updated)

  return {
    sessions,
    scannedFiles: uniqueFiles.length + scannedDatabases,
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
      path: path.join(openCodeData, 'storage', 'session'),
      harness: 'opencode',
      format: 'opencode-json',
      maxDepth: 2,
    },
    {
      path: path.join(openCodeData, 'opencode.db'),
      harness: 'opencode',
      format: 'opencode-db',
      maxDepth: 0,
    },
    {
      path: path.join(home, '.codex', 'sessions'),
      harness: 'codex',
      format: 'codex-jsonl',
      maxDepth: 5,
    },
    {
      path: path.join(appData, 'Claude'),
      harness: 'claude-desktop',
      format: 'claude-desktop-json',
      maxDepth: 5,
    },
    {
      path: path.join(appData, 'Claude Desktop'),
      harness: 'claude-desktop',
      format: 'claude-desktop-json',
      maxDepth: 5,
    },
    {
      path: path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Claude'),
      harness: 'claude-desktop',
      format: 'claude-desktop-json',
      maxDepth: 5,
    },
    {
      path: path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Claude Desktop'),
      harness: 'claude-desktop',
      format: 'claude-desktop-json',
      maxDepth: 5,
    },
    {
      path: path.join(home, 'Library', 'Application Support', 'Claude'),
      harness: 'claude-desktop',
      format: 'claude-desktop-json',
      maxDepth: 5,
    },
    {
      path: path.join(home, 'Library', 'Application Support', 'Claude Desktop'),
      harness: 'claude-desktop',
      format: 'claude-desktop-json',
      maxDepth: 5,
    },
    {
      path: path.join(home, '.config', 'Claude'),
      harness: 'claude-desktop',
      format: 'claude-desktop-json',
      maxDepth: 5,
    },
  ]

  for (const profileRoot of claudeDesktopAgentRoots()) {
    candidates.push(profileRoot)
  }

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

function claudeDesktopAgentRoots(): Array<Omit<DiscoveryRoot, 'exists'>> {
  const roots: Array<Omit<DiscoveryRoot, 'exists'>> = []
  const dataRoots = [
    path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Claude-Data'),
    path.join(appData, 'Claude'),
  ]

  for (const dataRoot of Array.from(new Set(dataRoots))) {
    if (!existsSync(dataRoot)) continue

    const directAgentSessions = path.join(dataRoot, 'local-agent-mode-sessions')
    if (existsSync(directAgentSessions)) {
      roots.push({
        path: directAgentSessions,
        harness: 'claude-desktop',
        format: 'claude-jsonl',
        maxDepth: 8,
      })
    }

    let entries: Dirent[]
    try {
      entries = readdirSync(dataRoot, { withFileTypes: true })
    } catch {
      continue
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const agentSessions = path.join(dataRoot, entry.name, 'local-agent-mode-sessions')
      if (existsSync(agentSessions)) {
        roots.push({
          path: agentSessions,
          harness: 'claude-desktop',
          format: 'claude-jsonl',
          maxDepth: 8,
        })
      }
    }
  }

  return roots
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
        if (format === 'claude-jsonl' && entry.name === 'subagents') return
        await walk(fullPath, depth + 1)
        return
      }

      if (!entry.isFile() || !isSourceFile(fullPath, directory, harness, format)) return
      const cwd = format === 'vscode-json'
        ? await readVsCodeWorkspaceCwd(path.dirname(path.dirname(fullPath)))
        : undefined
      const desktopMetadataPath = harness === 'claude-desktop' && format === 'claude-jsonl'
        ? claudeDesktopMetadataPath(fullPath)
        : undefined
      const metadataStat = desktopMetadataPath ? await statIfPresent(desktopMetadataPath) : null
      try {
        const [fileStat, directoryStat] = await Promise.all([
          fs.stat(fullPath),
          fs.stat(directory),
        ])
        const revisionParts = [fileStat.mtimeMs, fileStat.size, directoryStat.mtimeMs]
        if (desktopMetadataPath) {
          revisionParts.push(metadataStat?.mtimeMs ?? 0, metadataStat?.ctimeMs ?? 0, metadataStat?.size ?? 0)
        }
        if (format === 'opencode-json') {
          const messageDirectory = path.join(
            path.dirname(path.dirname(directory)),
            'message',
            path.parse(fullPath).name
          )
          const messageStat = await fs.stat(messageDirectory).catch(() => null)
          revisionParts.push(messageStat?.mtimeMs ?? 0)
        }
        const revision = revisionParts.join(':')
        files.push({ path: fullPath, harness, format, cwd, revision })
      } catch {
        // Skip files that disappear or become unreadable while walking.
      }
    })
  }

  await walk(root, 0)
  return files
}

function claudeDesktopMetadataPath(file: string): string | undefined {
  const projects = path.dirname(path.dirname(file))
  const claude = path.dirname(projects)
  const sessionDirectory = path.dirname(claude)
  if (path.basename(projects) !== 'projects' || path.basename(claude) !== '.claude' ||
      !path.basename(sessionDirectory).startsWith('local_')) return undefined
  return `${sessionDirectory}.json`
}

async function statIfPresent(file: string) {
  try {
    return await fs.stat(file)
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null
    throw error
  }
}

async function claudeDesktopProjectPaths(source: SourceFile, cwd: string, id: string): Promise<string[]> {
  const metadataPath = claudeDesktopMetadataPath(source.path)
  if (metadataPath) {
    let contents: string | undefined
    try {
      contents = await fs.readFile(metadataPath, 'utf8')
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
    }
    if (contents !== undefined) {
      const parsed: unknown = JSON.parse(contents)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`Invalid Claude Desktop metadata in ${metadataPath}`)
      }
      const metadata = asObject(parsed)
      if (metadata.cliSessionId && metadata.cliSessionId !== id) {
        throw new Error(`Claude Desktop session metadata does not match ${source.path}`)
      }
      if (metadata.userSelectedFolders !== undefined) {
        const folders = metadata.userSelectedFolders
        if (!Array.isArray(folders) ||
            !folders.every((folder: unknown): folder is string => typeof folder === 'string' && !!folder.trim())) {
          throw new Error(`Invalid Claude Desktop selected folders in ${metadataPath}`)
        }
        return folders.length > 0 ? folders : ['Claude Desktop']
      }
    }
  }

  const generated = /(?:^|[/\\])local-agent-mode-sessions[/\\][^/\\]+[/\\][^/\\]+[/\\]local_[^/\\]+[/\\]outputs[/\\]?$/i.test(cwd) ||
    /^\/sessions\/[^/\\]+\/?$/.test(cwd.trim())
  return cwd && !generated ? [cwd] : ['Claude Desktop']
}

function isSourceFile(
  fullPath: string,
  directory: string,
  harness: Harness,
  format: SourceFile['format']
): boolean {
  const extension = path.extname(fullPath).toLowerCase()
  if (harness === 'claude-desktop' && format === 'claude-jsonl' &&
      path.basename(fullPath).toLowerCase() === 'audit.jsonl') return false
  if (format === 'claude-desktop-json') {
    return extension === '.json'
  }
  if (format === 'vscode-json') {
    return (extension === '.json' || extension === '.jsonl') &&
      /(^|[/\\])(?:chatSessions|emptyWindowChatSessions)$/i.test(directory)
  }

  if (format === 'copilot-jsonl') return path.basename(fullPath) === 'events.jsonl'
  if (format === 'opencode-json') return extension === '.json'
  return extension === '.jsonl'
}

export async function parseSourceFile(source: SourceFile): Promise<IndexedSession | null> {
  if (source.format === 'opencode-json') return parseOpenCodeJson(source)
  if (source.format === 'opencode-db') return null
  if (source.format === 'vscode-json') return parseVsCodeChat(source)
  if (source.format === 'claude-desktop-json') return parseClaudeDesktopJson(source)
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
  let copilotInputTokens: number | undefined
  let copilotOutputTokens: number | undefined
  let copilotReasoningTokens: number | undefined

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
        if (source.harness === 'claude-code' && record.type === 'ai-title') {
          title = stringValue(record.aiTitle).trim() || title
        }

        const message = asObject(record.message)
        const role = message.role === 'user' || message.role === 'assistant' ? message.role : null
        const content = extractText(message.content)
        const reasoning = extractReasoning(message.content)
        const toolCalls = role === 'assistant' ? extractToolCalls(message.content) : []
        attachToolResults(message.content, toolCallsById, record.toolUseResult)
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
            cacheRead: numberValue(usage.cache_read_input_tokens),
            cacheWrite: numberValue(usage.cache_creation_input_tokens),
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
          const inputDetails = tokenDetails.filter((value) => asObject(value).tokenType === 'input')
          const detailedInput = inputDetails.reduce((total, value) => {
            const detail = asObject(value)
            return total + (numberValue(detail.tokenCount) ?? 0)
          }, 0)
          const rawInput = numberValue(usage.inputTokens) ?? numberValue(usage.input_tokens)
          const input = inputDetails.length > 0
            ? detailedInput
            : rawInput === undefined
              ? undefined
              : Math.max(0, rawInput - (numberValue(usage.cacheReadTokens) ?? 0) - (numberValue(usage.cacheWriteTokens) ?? 0))
          const output = numberValue(usage.outputTokens) ?? numberValue(usage.output_tokens)
          if (input !== undefined) copilotInputTokens = (copilotInputTokens ?? 0) + input
          if (output !== undefined) copilotOutputTokens = (copilotOutputTokens ?? 0) + output
          const reasoning = numberValue(usage.reasoningTokens)
          if (reasoning !== undefined) {
            copilotReasoningTokens = (copilotReasoningTokens ?? 0) + reasoning
          }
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
          const call = toolCallsById.get(stringValue(data.toolCallId))
          attachToolResult(
            toolCallsById,
            stringValue(data.toolCallId),
            toolResultText(data.result),
            data.success !== true
          )
          if (call) {
            const metrics = asObject(asObject(data.toolTelemetry).metrics)
            const exitCode = numberValue(asObject(data.shellExecution).exitCode) ?? numberValue(metrics.exit_code)
            const resultTokens = numberValue(metrics.result_token_count)
            if (exitCode !== undefined && Number.isInteger(exitCode)) call.exitCode = exitCode
            if (resultTokens !== undefined && Number.isInteger(resultTokens) && resultTokens >= 0) call.resultTokens = resultTokens
          }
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

  if (source.format === 'copilot-jsonl' && (copilotInputTokens !== undefined || copilotOutputTokens !== undefined || copilotReasoningTokens !== undefined)) {
    const assistantMessage = [...messages].reverse().find((message) => message.role === 'assistant')
    if (assistantMessage) {
      assistantMessage.tokens = {
        input: copilotInputTokens,
        output: copilotOutputTokens,
        reasoning: copilotReasoningTokens,
      }
    }
  }

  const projectPaths = source.harness === 'claude-desktop'
    ? await claudeDesktopProjectPaths(source, cwd, id)
    : undefined
  const session = buildSession(source, id, title, cwd, model, messages, created, updated, projectPaths)
  if (session && compactions.length > 0) session.compactions = compactions
  return session
}

async function parseClaudeDesktopJson(source: SourceFile): Promise<IndexedSession | null> {
  const data = JSON.parse(await fs.readFile(source.path, 'utf8')) as unknown
  const conversations = findClaudeDesktopConversations(data)
  const messages: IndexedMessage[] = []
  let created = 0
  let updated = 0
  let title = ''
  let model = ''

  for (const [conversationIndex, conversation] of conversations.entries()) {
    const conversationData = asObject(conversation)
    const id =
      stringValue(conversationData.uuid) ||
      stringValue(conversationData.id) ||
      `${path.parse(source.path).name}:${conversationIndex}`
    const messageValues = Array.isArray(conversationData.chat_messages)
      ? conversationData.chat_messages
      : Array.isArray(conversationData.messages)
        ? conversationData.messages
        : []
    const conversationCreated =
      parseTimestamp(conversationData.created_at) || parseTimestamp(conversationData.created)
    const conversationUpdated =
      parseTimestamp(conversationData.updated_at) || parseTimestamp(conversationData.updated)
    created ||= conversationCreated
    updated = Math.max(updated, conversationUpdated)
    title ||=
      stringValue(conversationData.name) ||
      stringValue(conversationData.title) ||
      stringValue(conversationData.summary)
    model ||=
      stringValue(conversationData.model) ||
      stringValue(asObject(conversationData.metadata).model)

    for (const [index, messageValue] of messageValues.entries()) {
      const message = asObject(messageValue)
      const sender = stringValue(message.sender).toLowerCase()
      const role: Role | null =
        sender === 'human' || sender === 'user'
          ? 'user'
          : sender === 'assistant' || sender === 'ai'
            ? 'assistant'
            : message.role === 'user'
              ? 'user'
              : message.role === 'assistant'
                ? 'assistant'
                : null
      if (!role) continue

      const content =
        stringValue(message.text) ||
        extractText(message.content) ||
        extractText(message.parts)
      if (!content) continue

      const timestamp =
        parseTimestamp(message.created_at) ||
        parseTimestamp(message.created) ||
        parseTimestamp(message.timestamp) ||
        created ||
        0
      created ||= timestamp
      updated = Math.max(updated, timestamp)
      messages.push({
        id:
          stringValue(message.uuid) ||
          stringValue(message.id) ||
          `${id}:message:${index}`,
        role,
        content,
        timestamp,
      })
    }
  }

  if (messages.length === 0) return null
  const sorted = [...messages].sort((a, b) => a.timestamp - b.timestamp)
  return buildSession(
    source,
    path.parse(source.path).name,
    title,
    '',
    model,
    sorted,
    created || sorted[0].timestamp,
    updated || sorted[sorted.length - 1].timestamp
  )
}

function findClaudeDesktopConversations(data: unknown): unknown[] {
  if (Array.isArray(data)) {
    return data.some((item) => Array.isArray(asObject(item).chat_messages) || Array.isArray(asObject(item).messages))
      ? data
      : []
  }

  const root = asObject(data)
  for (const key of ['conversations', 'chats', 'sessions', 'data']) {
    if (Array.isArray(root[key])) return root[key] as unknown[]
  }
  if (Array.isArray(root.chat_messages) || Array.isArray(root.messages)) return [root]
  return []
}

async function parseVsCodeChat(source: SourceFile): Promise<IndexedSession | null> {
  const contents = await fs.readFile(source.path, 'utf8')
  const data = source.path.toLowerCase().endsWith('.jsonl')
    ? parseVsCodeChatLog(contents)
    : JSON.parse(contents) as Record<string, unknown>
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

function parseVsCodeChatLog(contents: string): Record<string, unknown> {
  let data: Record<string, unknown> | undefined

  for (const line of contents.split(/\r?\n/)) {
    if (!line.trim()) continue
    const operation = asObject(JSON.parse(line))
    if (operation.kind === 0) {
      if (!operation.v || typeof operation.v !== 'object' || Array.isArray(operation.v)) {
        throw new Error('Invalid VS Code chat snapshot')
      }
      data = operation.v as Record<string, unknown>
      continue
    }

    if (!data || !Array.isArray(operation.k) || operation.k.length === 0) {
      throw new Error('Invalid VS Code chat operation')
    }
    let target: unknown = data
    for (const key of operation.k.slice(0, -1)) {
      if ((typeof key !== 'string' && !Number.isInteger(key)) ||
          key === '__proto__' || key === 'constructor' || key === 'prototype' ||
          !target || typeof target !== 'object' || !Object.hasOwn(target, key)) {
        throw new Error('Invalid VS Code chat operation path')
      }
      target = (target as Record<string | number, unknown>)[key]
    }
    const key = operation.k[operation.k.length - 1]
    if ((typeof key !== 'string' && !Number.isInteger(key)) ||
        key === '__proto__' || key === 'constructor' || key === 'prototype' ||
        !target || typeof target !== 'object') {
      throw new Error('Invalid VS Code chat operation path')
    }
    const container = target as Record<string | number, unknown>
    if (operation.kind === 1) {
      container[key] = operation.v
    } else if (operation.kind === 2 && Array.isArray(container[key]) && Array.isArray(operation.v)) {
      container[key].push(...operation.v)
    } else {
      throw new Error('Invalid VS Code chat operation')
    }
  }
  if (!data) throw new Error('Missing VS Code chat snapshot')
  return data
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

interface OpenCodeEntry {
  info: Record<string, unknown>
  parts: Record<string, unknown>[]
}

async function readJsonObjects(directory: string): Promise<Record<string, unknown>[]> {
  let names: string[]
  try {
    names = (await fs.readdir(directory)).filter((name) => name.endsWith('.json')).sort()
  } catch {
    return []
  }
  const objects: Record<string, unknown>[] = []
  for (const name of names) {
    try {
      objects.push(asObject(JSON.parse(await fs.readFile(path.join(directory, name), 'utf8'))))
    } catch {
      // Skip partially written files.
    }
  }
  return objects
}

async function parseOpenCodeJson(source: SourceFile): Promise<IndexedSession | null> {
  const info = asObject(JSON.parse(await fs.readFile(source.path, 'utf8')))
  const sessionId = stringValue(info.id)
  if (!sessionId) return null

  const storage = path.dirname(path.dirname(path.dirname(source.path)))
  const messageInfos = await readJsonObjects(path.join(storage, 'message', sessionId))
  const entries: OpenCodeEntry[] = []
  for (const messageInfo of messageInfos) {
    const parts = await readJsonObjects(path.join(storage, 'part', stringValue(messageInfo.id)))
    entries.push({ info: messageInfo, parts })
  }
  return buildOpenCodeSession(source, info, entries)
}

async function readOpenCodeDatabase(
  databasePath: string
): Promise<{ sessions: IndexedSession[]; fetched: boolean }> {
  const stats = await Promise.all(
    [databasePath, `${databasePath}-wal`].map((file) => fs.stat(file).catch(() => null))
  )
  const revision = stats.map((stat) => (stat ? `${stat.mtimeMs}:${stat.size}` : '0')).join('|')
  const cached = openCodeDbCache.get(databasePath)
  if (cached?.revision === revision) return { sessions: cached.sessions, fetched: false }

  const database = new DatabaseSync(databasePath, { readOnly: true })
  const sessions: IndexedSession[] = []
  try {
    const sessionRows = database.prepare('SELECT * FROM session').all() as Record<string, unknown>[]
    const messageRows = database
      .prepare('SELECT id, session_id, data FROM message ORDER BY time_created, id')
      .all() as Record<string, unknown>[]
    const partRows = database
      .prepare('SELECT message_id, data FROM part ORDER BY time_created, id')
      .all() as Record<string, unknown>[]

    const partsByMessage = new Map<string, Record<string, unknown>[]>()
    for (const row of partRows) {
      const messageId = stringValue(row.message_id)
      const list = partsByMessage.get(messageId) || []
      list.push(asObject(parseJsonValue(row.data)))
      partsByMessage.set(messageId, list)
    }

    const entriesBySession = new Map<string, OpenCodeEntry[]>()
    for (const row of messageRows) {
      const messageId = stringValue(row.id)
      const sessionId = stringValue(row.session_id)
      const list = entriesBySession.get(sessionId) || []
      list.push({
        info: { ...asObject(parseJsonValue(row.data)), id: messageId },
        parts: partsByMessage.get(messageId) || [],
      })
      entriesBySession.set(sessionId, list)
    }

    for (const row of sessionRows) {
      const info = {
        ...row,
        time: { created: row.time_created, updated: row.time_updated },
      }
      const session = buildOpenCodeSession(
        { path: databasePath, harness: 'opencode', format: 'opencode-db', revision },
        info,
        entriesBySession.get(stringValue(row.id)) || []
      )
      if (session) sessions.push(session)
    }
  } finally {
    database.close()
  }

  openCodeDbCache.set(databasePath, { revision, sessions })
  return { sessions, fetched: true }
}

function buildOpenCodeSession(
  source: SourceFile,
  info: Record<string, unknown>,
  entries: OpenCodeEntry[]
): IndexedSession | null {
  const messages: IndexedMessage[] = []
  let model = ''

  for (const entry of entries) {
    const role = entry.info.role
    if (role !== 'user' && role !== 'assistant') continue

    const text: string[] = []
    const reasoning: string[] = []
    const toolCalls: IndexedToolCall[] = []
    for (const part of entry.parts) {
      if (part.type === 'text') {
        if (part.ignored === true) continue
        const value = stringValue(part.text).trim()
        if (value) text.push(value)
      } else if (part.type === 'reasoning') {
        const value = stringValue(part.text).trim()
        if (value) reasoning.push(value)
      } else if (part.type === 'tool') {
        const state = asObject(part.state)
        const call = toToolCall(
          stringValue(part.callID) || stringValue(part.id),
          stringValue(part.tool),
          state.input
        )
        if (state.status === 'completed') call.result = stringValue(state.output)
        else if (state.status === 'error') {
          call.result = stringValue(state.error)
          call.isError = true
        }
        toolCalls.push(call)
      }
    }
    if (!text.length && !toolCalls.length) continue

    const modelInfo = asObject(entry.info.model)
    model = stringValue(entry.info.modelID) || stringValue(modelInfo.modelID) || model
    const tokens = asObject(entry.info.tokens)
    const input = numberValue(tokens.input)
    const output = numberValue(tokens.output)
    const reasoningTokens = numberValue(tokens.reasoning)
    messages.push({
      id: stringValue(entry.info.id),
      role,
      content: text.join('\n\n'),
      timestamp: parseTimestamp(asObject(entry.info.time).created),
      reasoning: reasoning.length ? reasoning.join('\n') : undefined,
      toolCalls: toolCalls.length ? toolCalls : undefined,
      tokens: input !== undefined || output !== undefined || reasoningTokens !== undefined
        ? { input, output, ...(reasoningTokens !== undefined ? { reasoning: reasoningTokens } : {}) }
        : undefined,
    })
  }

  const time = asObject(info.time)
  const title = stringValue(info.title)
  return buildSession(
    source,
    stringValue(info.id),
    /^(New session|Child session) - /.test(title) ? '' : title,
    stringValue(info.directory),
    model,
    messages,
    parseTimestamp(time.created),
    parseTimestamp(time.updated)
  )
}

// Claude sessions started without a folder get a generated /sessions/<name> cwd
const NO_FOLDER_PROJECT = '--no-folder--'

function buildSession(
  source: SourceFile,
  id: string,
  explicitTitle: string,
  cwd: string,
  model: string,
  messages: IndexedMessage[],
  created: number,
  updated: number,
  projectPaths?: string[]
): IndexedSession | null {
  messages.sort((a, b) => a.timestamp - b.timestamp)
  if (messages.length === 0) return null

  if (source.harness === 'claude-code' && /^\/sessions\/[^/\\]+\/?$/.test(cwd.trim())) {
    cwd = NO_FOLDER_PROJECT
  }
  if (source.harness === 'claude-desktop' && !projectPaths && !cwd) projectPaths = ['Claude Desktop']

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
      projectPaths,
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
  toolCallsById: Map<string, IndexedToolCall>,
  toolUseResult: unknown
): void {
  if (!Array.isArray(value)) return
  const results = value.filter((part) => asObject(part).type === 'tool_result')
  for (const part of value) {
    const item = asObject(part)
    if (item.type !== 'tool_result') continue
    const call = toolCallsById.get(stringValue(item.tool_use_id))
    attachToolResult(
      toolCallsById,
      stringValue(item.tool_use_id),
      extractText(item.content),
      item.is_error === true
    )
    if (call && item.is_error === true && (call.name === 'Bash' || call.name === 'PowerShell')) {
      const match = /^Exit code:?\s+(-?\d+)(?:\r?\n|$)/i.exec(extractText(item.content))
      if (match && Number.isSafeInteger(Number(match[1]))) call.exitCode = Number(match[1])
    }
    if (call && item.is_error !== true && results.length === 1) {
      call.fileChange = claudeFileChange(call, toolUseResult)
    }
  }
}

function claudeFileChange(
  call: IndexedToolCall,
  value: unknown
): IndexedToolCall['fileChange'] {
  if (call.name !== 'Edit' && call.name !== 'Write') return undefined
  const result = asObject(value)
  const action = call.name === 'Edit' || result.type === 'update'
    ? 'updated'
    : result.type === 'create' ? 'created' : undefined
  if (action === 'created') {
    const content = typeof result.content === 'string'
      ? result.content
      : result.userModified === true ? undefined : asObject(call.input).content
    if (typeof content !== 'string') return { action }
    return { action, added: content === '' ? 0 : content.split('\n').length - (content.endsWith('\n') ? 1 : 0), removed: 0 }
  }
  if (!Array.isArray(result.structuredPatch)) return { action }
  let added = 0
  let removed = 0
  for (const hunk of result.structuredPatch) {
    const lines = asObject(hunk).lines
    if (!Array.isArray(lines) || !lines.every((line) => typeof line === 'string')) return { action }
    for (const line of lines) {
      if (line.startsWith('+')) added++
      else if (line.startsWith('-')) removed++
    }
  }
  return { action, added, removed }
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
