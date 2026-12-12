import React from 'react'
import { Search } from 'lucide-react'
import { useSessionStore } from '@/store/sessions'
import { getHarnessLabel } from '@/utils/helpers'
import type { SessionHarness } from '@/types'

export const SearchBar: React.FC = () => {
  const [text, setText] = React.useState('')
  const [harness, setHarness] = React.useState<SessionHarness | ''>('')
  const [project, setProject] = React.useState('')
  const sessions = useSessionStore((state) => state.sessions)
  const { search } = useSessionStore()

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

  const applyFilters = (
    nextText = text,
    nextHarness: SessionHarness | '' = harness,
    nextProject = project
  ) => {
    search({
      text: nextText.trim() || undefined,
      harness: nextHarness || undefined,
      project: nextProject || undefined,
      sortBy: 'updated',
      sortOrder: 'desc',
    })
  }

  return (
    <div className="mb-6 space-y-3">
      <div className="relative">
        <Search className="absolute left-3 top-3 h-5 w-5 text-gray-400" />
        <input
          type="text"
          placeholder="Search sessions by title or content..."
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            applyFilters(e.target.value)
          }}
          className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm text-gray-600">
          Project
          <select
            value={project}
            onChange={(e) => {
              setProject(e.target.value)
              applyFilters(text, harness, e.target.value)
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
            value={harness}
            onChange={(e) => {
              const nextHarness = e.target.value as SessionHarness | ''
              setHarness(nextHarness)
              applyFilters(text, nextHarness)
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
      </div>
    </div>
  )
}
