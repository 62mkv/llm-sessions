import React from 'react'
import { SearchBar } from './SearchBar'
import { SessionList } from './SessionList'
import { SessionDetail } from './SessionDetail'
import { Statistics } from './Statistics'
import { ImportExport } from './ImportExport'
import { ErrorBanner } from './ErrorBanner'
import type { Session } from '@/types'

export const App: React.FC = () => {
  const [selectedSession, setSelectedSession] = React.useState<Session | null>(null)
  const [view, setView] = React.useState<'list' | 'stats'>('list')

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="border-b border-gray-200 bg-white shadow-sm">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <h1 className="text-3xl font-bold text-gray-900">LLM Sessions Viewer</h1>
          <p className="mt-1 text-sm text-gray-600">
            Search, read, summarize, and collect statistics from LLM sessions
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
          <div className="lg:col-span-2">
            {view === 'list' ? (
              <SessionList onSelectSession={setSelectedSession} selectedId={selectedSession?.id} />
            ) : (
              <Statistics />
            )}
          </div>

          {/* Right Panel */}
          <div className="space-y-6">
            <SessionDetail session={selectedSession} />
            <ImportExport />
          </div>
        </div>
      </main>
    </div>
  )
}
