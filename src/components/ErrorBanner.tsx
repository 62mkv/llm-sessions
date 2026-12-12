import React from 'react'
import { AlertCircle, X } from 'lucide-react'
import { useSessionStore } from '@/store/sessions'

export const ErrorBanner: React.FC = () => {
  const { error, setError } = useSessionStore()

  if (!error) return null

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
      <div className="flex items-center gap-3">
        <AlertCircle className="h-5 w-5 flex-shrink-0" />
        <span className="text-sm">{error}</span>
      </div>
      <button onClick={() => setError(null)} className="text-red-600 hover:text-red-700">
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
