import packageMetadata from '../../package.json'

export function AppVersion() {
  return (
    <div
      className="fixed bottom-3 left-3 z-50 rounded-md border border-gray-200 bg-white px-2 py-1 text-xs text-gray-500 shadow-sm"
      aria-label={`App version ${packageMetadata.version}`}
    >
      v{packageMetadata.version}
    </div>
  )
}
