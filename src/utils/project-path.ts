import type { Session } from '@/types'

export function normalizeProjectPath(path: string): string {
  if (!/^(?:[a-z]:[\\/]|\\\\|\/\/)/i.test(path)) return path

  const normalized = path.replace(/\//g, '\\').toLowerCase()
  if (/^[a-z]:\\+$/.test(normalized)) return normalized.slice(0, 3)
  return normalized.replace(/\\+$/, '')
}

export function getProjectOptions(sessions: Session[]): [string, string][] {
  const paths = new Map<string, string>()
  for (const session of sessions) {
    const cwd = session.metadata?.cwd
    if (cwd) {
      const key = normalizeProjectPath(cwd)
      if (!paths.has(key)) paths.set(key, cwd)
    }
  }
  return [...paths].sort((a, b) => a[1].localeCompare(b[1]))
}
