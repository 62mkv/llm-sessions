import type { Session } from '@/types'
import { calculateTokenStats } from './helpers'

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_DAILY_BUCKETS = 21

export interface SessionChartBucket {
  day: number
  sessions: number
  tokens: number
  measuredSessions: number
}

function localDay(timestamp: number): number | null {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null
  const date = new Date(timestamp)
  if (!Number.isFinite(date.getTime())) return null
  const calendarDate = new Date(0)
  calendarDate.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate())
  calendarDate.setUTCHours(0, 0, 0, 0)
  return Math.floor(calendarDate.getTime() / DAY_MS)
}

function monday(day: number): number {
  return day - (((day + 3) % 7 + 7) % 7)
}

export function buildSessionChart(sessions: Session[]) {
  const datedSessions = sessions.flatMap((session) => {
    const day = localDay(session.created)
    return day === null ? [] : [{ session, day }]
  })
  if (!datedSessions.length) {
    return { period: 'day' as const, buckets: [], omitted: sessions.length }
  }

  let first = datedSessions[0].day
  let last = first
  for (const { day } of datedSessions) {
    first = Math.min(first, day)
    last = Math.max(last, day)
  }

  const period = last - first + 1 <= MAX_DAILY_BUCKETS ? 'day' : 'week'
  const step = period === 'day' ? 1 : 7
  const start = period === 'day' ? first : monday(first)
  const end = period === 'day' ? last : monday(last)
  const buckets: SessionChartBucket[] = []
  for (let day = start; day <= end; day += step) {
    buckets.push({ day, sessions: 0, tokens: 0, measuredSessions: 0 })
  }

  for (const { session, day } of datedSessions) {
    const bucket = buckets[Math.floor((day - start) / step)]
    const tokens = calculateTokenStats(session)
    bucket.sessions++
    bucket.tokens += tokens.total
    if (tokens.hasInput || tokens.hasOutput || tokens.hasCacheRead || tokens.hasCacheWrite) {
      bucket.measuredSessions++
    }
  }

  return { period, buckets, omitted: sessions.length - datedSessions.length }
}

export function formatChartDay(day: number): string {
  return new Date(day * DAY_MS).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
