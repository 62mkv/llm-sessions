import React from 'react'
import { Upload, Download, Trash2, RefreshCw, CheckCircle2 } from 'lucide-react'
import { useSessionStore } from '@/store/sessions'
import { loadLocalSessions, loadSessionsFromFiles, exportSessionsToJSON } from '@/utils/helpers'

export const ImportExport: React.FC = () => {
  const { sessions, setSessions, setError, loading, setLoading } = useSessionStore()
  const fileInputRef = React.useRef<HTMLInputElement>(null)
  const [refreshHint, setRefreshHint] = React.useState<string | null>(null)
  const hintTimerRef = React.useRef<number | null>(null)

  React.useEffect(() => () => {
    if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current)
  }, [])

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return

    try {
      const newSessions = await loadSessionsFromFiles(e.target.files)
      if (newSessions.length > 0) {
        setSessions([...sessions, ...newSessions])
        setError(null)
      } else {
        setError('No valid session files found')
      }
    } catch (error) {
      setError(`Import failed: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleExport = () => {
    if (sessions.length === 0) {
      setError('No sessions to export')
      return
    }

    const json = exportSessionsToJSON(sessions)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `sessions-${Date.now()}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const handleClear = () => {
    if (window.confirm('Are you sure? This will clear all sessions.')) {
      setSessions([])
    }
  }

  const handleRefresh = async () => {
    setLoading(true)
    try {
      const importedSessions = sessions.filter((session) => !session.metadata?.sourcePath)
      const result = await loadLocalSessions(true)
      setSessions([...result.sessions, ...importedSessions])
      const fetchedFiles = result.fetchedFiles ?? 0
      const elapsedMs = result.elapsedMs ?? 0
      setRefreshHint(
        `${fetchedFiles} ${fetchedFiles === 1 ? 'session' : 'sessions'} fetched in ${elapsedMs} ms`
      )
      if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current)
      hintTimerRef.current = window.setTimeout(() => {
        setRefreshHint(null)
        hintTimerRef.current = null
      }, 5000)
      setError(
        result.failedFiles > 0
          ? `Indexed ${result.sessions.length} sessions; skipped ${result.failedFiles} unreadable files`
          : null
      )
    } catch (error) {
      setError(
        error instanceof Error ? `Local indexing failed: ${error.message}` : 'Local indexing failed'
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="mb-4">
        <h3 className="font-semibold text-gray-900">Data Management</h3>
        <p className="text-sm text-gray-600">Import/export sessions or clear all data</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={handleRefresh}
          disabled={loading}
          className="flex items-center gap-2 rounded-lg bg-purple-600 px-4 py-2 font-medium text-white hover:bg-purple-700 disabled:cursor-wait disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh local
        </button>

        <button
          onClick={() => fileInputRef.current?.click()}
          className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700"
        >
          <Upload className="h-4 w-4" />
          Import
        </button>

        <button
          onClick={handleExport}
          className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 font-medium text-white hover:bg-green-700"
        >
          <Download className="h-4 w-4" />
          Export
        </button>

        <button
          onClick={handleClear}
          className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700"
        >
          <Trash2 className="h-4 w-4" />
          Clear
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".json"
        onChange={handleImport}
        className="hidden"
      />

      <p className="mt-3 text-xs text-gray-500">
        {sessions.length} session{sessions.length !== 1 ? 's' : ''} loaded
      </p>
      <p className="mt-1 text-xs text-gray-500">
        Local profile files are only read; this app never modifies them.
      </p>
    </div>
    {refreshHint && (
      <div
        role="status"
        className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-lg border border-purple-200 bg-white px-4 py-3 text-sm font-medium text-gray-800 shadow-lg"
      >
        <CheckCircle2 className="h-5 w-5 text-purple-600" />
        {refreshHint}
      </div>
    )}
    </>
  )
}
