import React from 'react'
import { Upload, Download, Trash2 } from 'lucide-react'
import { useSessionStore } from '@/store/sessions'
import { loadSessionsFromFiles, exportSessionsToJSON } from '@/utils/helpers'

export const ImportExport: React.FC = () => {
  const { sessions, setSessions, setError } = useSessionStore()
  const fileInputRef = React.useRef<HTMLInputElement>(null)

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

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="mb-4">
        <h3 className="font-semibold text-gray-900">Data Management</h3>
        <p className="text-sm text-gray-600">Import/export sessions or clear all data</p>
      </div>

      <div className="flex gap-2">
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
    </div>
  )
}
