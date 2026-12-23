import React from 'react'
import { SearchBar } from './SearchBar'
import { SessionList } from './SessionList'
import { Statistics } from './Statistics'
import { ImportExport } from './ImportExport'
import { ErrorBanner } from './ErrorBanner'
import { SessionView } from './SessionView'
import { AppVersion } from './AppVersion'
import { SessionChart } from './SessionChart'
import { useSessionStore } from '@/store/sessions'
import { loadLocalSessions } from '@/utils/helpers'

export const App: React.FC = () => {
  const [routeSessionId, setRouteSessionId] = React.useState(readRouteSessionId)
  const [view, setView] = React.useState<'list' | 'stats'>('list')
  const sessions = useSessionStore((state) => state.sessions)
  const loading = useSessionStore((state) => state.loading)
  const setSessions = useSessionStore((state) => state.setSessions)
  const setLoading = useSessionStore((state) => state.setLoading)
  const setError = useSessionStore((state) => state.setError)

  React.useEffect(() => {
    let active = true

    const indexSessions = async () => {
      setLoading(true)
      try {
        const result = await loadLocalSessions()
        if (active) setSessions(result.sessions)
      } catch (error) {
        if (active) {
          setError(
            error instanceof Error
              ? `Unable to index local sessions: ${error.message}`
              : 'Unable to index local sessions'
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void indexSessions()
    return () => {
      active = false
    }
  }, [setError, setLoading, setSessions])

  React.useEffect(() => {
    const handleHashChange = () => {
      const nextRouteSessionId = readRouteSessionId()
      setRouteSessionId(nextRouteSessionId)
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  const routedSession = sessions.find((session) => session.id === routeSessionId)

  if (routeSessionId && routedSession) {
    return (
      <div className="min-h-screen bg-gray-50">
        <SessionView
          session={routedSession}
          onBack={() => {
            window.location.hash = ''
          }}
        />
        <AppVersion />
      </div>
    )
  }

  if (routeSessionId) {
    return (
      <div className="min-h-screen bg-gray-50">
        <main className="mx-auto max-w-3xl px-4 py-16 text-center">
          <p className="text-gray-600">
            {loading ? 'Loading session...' : 'This session is not available in the current index.'}
          </p>
          {!loading && (
            <button
              onClick={() => {
                window.location.hash = ''
              }}
              className="mt-4 font-medium text-purple-700"
            >
              Back to sessions
            </button>
          )}
        </main>
        <AppVersion />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="border-b border-gray-200 bg-white shadow-sm">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <h1 className="text-3xl font-bold text-gray-900">LLM Sessions Viewer</h1>
          <p className="mt-1 text-sm text-gray-600">
            Search, read, summarize, and collect statistics from locally indexed LLM sessions
          </p>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Error Banner */}
        <div className="mb-6">
          <ErrorBanner />
        </div>

        {/* Controls */}
        <div className="mb-8 space-y-4">
          <SearchBar />

          <div className="flex gap-2">
            <button
              onClick={() => setView('list')}
              className={`rounded-lg px-4 py-2 font-medium transition-colors ${
                view === 'list'
                  ? 'bg-purple-600 text-white'
                  : 'bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              Sessions
            </button>
            <button
              onClick={() => setView('stats')}
              className={`rounded-lg px-4 py-2 font-medium transition-colors ${
                view === 'stats'
                  ? 'bg-purple-600 text-white'
                  : 'bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              Statistics
            </button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Left Panel */}
          <div className="min-w-0 lg:col-span-2">
            {view === 'list' ? (
              <>
                <SessionChart />
                <SessionList
                  onSelectSession={(session) => {
                    window.location.hash = `/sessions/${encodeURIComponent(session.id)}`
                  }}
                />
              </>
            ) : (
              <Statistics />
            )}
          </div>

          {/* Right Panel */}
          <div className="space-y-6">
            <ImportExport />
          </div>
        </div>
      </main>
      <AppVersion />
    </div>
  )
}

function readRouteSessionId(): string | null {
  const match = window.location.hash.match(/^#\/sessions\/(.+)$/)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}
