import React from 'react'
import { Search, Filter, Download, Upload } from 'lucide-react'
import { useSessionStore } from '@/store/sessions'
import type { SearchQuery } from '@/types'

export const SearchBar: React.FC = () => {
  const [text, setText] = React.useState('')
  const { search, clearFilters } = useSessionStore()

  const handleSearch = (value: string) => {
    setText(value)
    if (value.trim()) {
      search({ text: value })
    } else {
      clearFilters()
    }
  }

  return (
    <div className="mb-6 space-y-4">
      <div className="relative">
        <Search className="absolute left-3 top-3 h-5 w-5 text-gray-400" />
        <input
          type="text"
          placeholder="Search sessions by title or content..."
          value={text}
          onChange={(e) => handleSearch(e.target.value)}
          className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500"
        />
      </div>
    </div>
  )
}
