import React from 'react'
import { Search } from 'lucide-react'
import { useSessionStore } from '@/store/sessions'
import { getHarnessLabel } from '@/utils/helpers'
import type { SearchQuery, SessionHarness } from '@/types'

export const SearchBar: React.FC = () => {
  const sessions = useSessionStore((state) => state.sessions)
  const query = useSessionStore((state) => state.query)
  const search = useSessionStore((state) => state.search)

  const projects = React.useMemo(
    () =>
      Array.from(
        new Set(
          sessions
            .map((session) => session.metadata?.cwd)
            .filter((cwd): cwd is string => Boolean(cwd))
        )
      ).sort((a, b) => a.localeCompare(b)),
    [sessions]
  )
  const harnesses = React.useMemo(
    () =>
      Array.from(new Set(sessions.map((session) => session.harness))).sort((a, b) =>
        getHarnessLabel(a).localeCompare(getHarnessLabel(b))
      ),
    [sessions]
  )

  const applyFilters = (changes: Partial<SearchQuery>) => {
    search({
      ...query,
      ...changes,
    })
  }

  return (
    <div className="mb-6 space-y-3">
      <div className="relative">
        <Search className="absolute left-3 top-3 h-5 w-5 text-gray-400" />
        <input
          type="text"
          placeholder="Search sessions by title or content..."
          value={query.text || ''}
          onChange={(e) => {
            applyFilters({ text: e.target.value })
          }}
          className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm text-gray-600">
          Project
          <select
            value={query.project || ''}
            onChange={(e) => {
              applyFilters({ project: e.target.value || undefined })
            }}
            className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-purple-500"
          >
            <option value="">All projects</option>
            {projects.map((cwd) => (
              <option key={cwd} value={cwd}>
                {cwd}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-gray-600">
          Harness
          <select
            value={query.harness || ''}
            onChange={(e) => {
              const nextHarness = e.target.value as SessionHarness | ''
              applyFilters({ harness: nextHarness || undefined })
            }}
            className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-purple-500"
          >
            <option value="">All harnesses</option>
            {harnesses.map((value) => (
              <option key={value} value={value}>
                {getHarnessLabel(value)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-gray-600">
          Sort
          <select
            value={`${query.sortBy || 'updated'}-${query.sortOrder || 'desc'}`}
            onChange={(e) => {
              const [sortBy, sortOrder] = e.target.value.split('-') as [
                'created' | 'updated',
                'asc' | 'desc',
              ]
              applyFilters({ sortBy, sortOrder })
            }}
            className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-purple-500"
          >
            <option value="updated-desc">Modified: newest first</option>
            <option value="updated-asc">Modified: oldest first</option>
            <option value="created-desc">Created: newest first</option>
            <option value="created-asc">Created: oldest first</option>
          </select>
        </label>
      </div>
    </div>
  )
}
