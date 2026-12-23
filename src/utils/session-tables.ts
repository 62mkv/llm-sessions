import type { Session, ToolCall } from '@/types'

type FileAction = 'created' | 'updated' | 'deleted'

export interface FileChange {
  path: string
  action: FileAction
  added?: number
  removed?: number
}

export interface FileRow {
  name: string
  path: string
  calls: number
  created: number
  updated: number
  deleted: number
  added?: number
  removed?: number
  partialLines: boolean
}

export interface ToolRow {
  name: string
  command: string
  arguments: string
  output: string
  result: string
}

export interface TableColumn<T> {
  value: (row: T) => string
  sortValue?: (row: T) => string | number | undefined
}

export function selectTableRows<T>(
  rows: T[],
  columns: TableColumn<T>[],
  filter: string,
  sort?: { column: number; direction: 'ascending' | 'descending' }
): T[] {
  const query = filter.toLocaleLowerCase()
  const visible = rows.filter((row) =>
    columns.some((column) => (column.value(row) || '—').toLocaleLowerCase().includes(query))
  )
  if (sort) {
    const column = columns[sort.column]
    visible.sort((a, b) => {
      const left = column.sortValue ? column.sortValue(a) : column.value(a)
      const right = column.sortValue ? column.sortValue(b) : column.value(b)
      if (left === undefined && right === undefined) return 0
      if (left === undefined) return 1
      if (right === undefined) return -1
      const result = typeof left === 'number' && typeof right === 'number'
        ? left - right
        : String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: 'base' })
      return sort.direction === 'ascending' ? result : -result
    })
  }
  return visible
}

export function getFileChanges(call: ToolCall): FileChange[] {
  if (call.isError || call.result === undefined) return []
  if ((call.name === 'Edit' || call.name === 'Write') &&
      call.input && typeof call.input === 'object' &&
      'file_path' in call.input && typeof call.input.file_path === 'string' && call.input.file_path) {
    const action = call.fileChange?.action ?? (call.name === 'Edit' ? 'updated' : undefined)
    return action ? [{ path: call.input.file_path, action, added: call.fileChange?.added, removed: call.fileChange?.removed }] : []
  }
  if (call.name === 'edit' && call.input && typeof call.input === 'object' &&
      'path' in call.input && typeof call.input.path === 'string' && call.input.path &&
      'old_str' in call.input && 'new_str' in call.input) {
    return [{ path: call.input.path, action: 'updated' }]
  }
  return getPatchChanges(call)
}

function getPatchChanges(call: ToolCall): FileChange[] {
  if (call.name !== 'apply_patch') return []
  const input = typeof call.input === 'string'
    ? call.input
    : call.input && typeof call.input === 'object' && 'patch' in call.input
      ? call.input.patch
      : undefined
  if (typeof input !== 'string') return []
  const lines = input.split(/\r?\n/)
  if (lines[0] !== '*** Begin Patch' || !lines.includes('*** End Patch')) return []
  const changes: FileChange[] = []
  let current: FileChange | undefined
  for (const line of lines) {
    if (line === '*** End Patch') break
    const header = /^\*\*\* (Add|Update|Delete) File: (.+)$/.exec(line)
    if (header) {
      current = {
        path: header[2],
        action: header[1] === 'Add' ? 'created' : header[1] === 'Update' ? 'updated' : 'deleted',
        added: 0,
        removed: 0,
      }
      changes.push(current)
    } else if (current?.action === 'created' || current?.action === 'updated') {
      if (line.startsWith('+')) current.added = (current.added ?? 0) + 1
      else if (current.action === 'updated' && line.startsWith('-')) current.removed = (current.removed ?? 0) + 1
    }
  }
  return changes
}

export function getFileRows(session: Session): FileRow[] {
  const rows = new Map<string, FileRow>()
  for (const message of session.messages) {
    for (const call of message.toolCalls || []) {
      const changes = getFileChanges(call)
      const paths = new Set([...changes, ...getPatchChanges(call)].map((change) => change.path))
      if (call.input && typeof call.input === 'object') {
        for (const [key, value] of Object.entries(call.input)) {
          if (['path', 'file_path', 'filePath'].includes(key) && typeof value === 'string' && value) paths.add(value)
          if (['paths', 'file_paths', 'filePaths'].includes(key) && Array.isArray(value)) {
            for (const item of value) if (typeof item === 'string' && item) paths.add(item)
          }
        }
      }
      for (const path of paths) {
        let row = rows.get(path)
        if (!row) {
          row = { name: path.split(/[\\/]/).pop() || path, path, calls: 0, created: 0, updated: 0, deleted: 0, partialLines: false }
          rows.set(path, row)
        }
        row.calls++
        for (const change of changes.filter((item) => item.path === path)) {
          row[change.action]++
          if (change.added === undefined || change.removed === undefined) {
            row.partialLines = true
          } else {
            row.added = (row.added ?? 0) + change.added
            row.removed = (row.removed ?? 0) + change.removed
          }
        }
      }
    }
  }
  return [...rows.values()]
}

function formatValue(value: unknown): string {
  if (value === undefined) return ''
  if (typeof value === 'string') return value
  return JSON.stringify(value, null, 2) ?? ''
}

export function getToolRows(session: Session): ToolRow[] {
  return session.messages.flatMap((message) => (message.toolCalls || []).map((call) => {
    let command = ''
    let args = call.input
    if (call.input && typeof call.input === 'object' && !Array.isArray(call.input)) {
      const input = call.input as Record<string, unknown>
      const key = ['command', 'cmd', 'script'].find((name) =>
        typeof input[name] === 'string' ||
        (Array.isArray(input[name]) && input[name].every((part) => typeof part === 'string'))
      )
      if (key) {
        command = formatValue(input[key])
        const remaining = Object.fromEntries(Object.entries(input).filter(([name]) => name !== key))
        args = Object.keys(remaining).length ? remaining : undefined
      }
    }
    const status = call.isError ? 'Failed' : call.result !== undefined ? 'Completed' : 'Pending'
    return {
      name: call.name,
      command,
      arguments: formatValue(args),
      output: call.result ?? '',
      result: call.exitCode !== undefined ? `${status} (exit code ${call.exitCode})` : status,
    }
  }))
}

export interface ToolStats {
  name: string
  calls: number
  resultTokens?: number
  measuredCalls: number
}

export function getToolStats(session: Session): ToolStats[] {
  const stats = new Map<string, ToolStats>()
  for (const message of session.messages) {
    for (const call of message.toolCalls || []) {
      const item = stats.get(call.name) ?? { name: call.name, calls: 0, measuredCalls: 0 }
      item.calls++
      if (typeof call.resultTokens === 'number' && Number.isFinite(call.resultTokens) && call.resultTokens >= 0) {
        item.resultTokens = (item.resultTokens ?? 0) + call.resultTokens
        item.measuredCalls++
      }
      stats.set(call.name, item)
    }
  }
  return [...stats.values()]
}
