import React from 'react'
import type { Session } from '@/types'
import { getFileRows, getToolRows, getToolStats, selectTableRows } from '@/utils/session-tables'
import type { FileRow, TableColumn, ToolRow, ToolStats } from '@/utils/session-tables'

interface Column<T> extends TableColumn<T> {
  label: string
  multiline?: boolean
  render?: (row: T) => React.ReactNode
}

function DataTable<T>({ label, rows, columns, filterable = true }: {
  label: string
  rows: T[]
  columns: Column<T>[]
  filterable?: boolean
}) {
  const [filter, setFilter] = React.useState('')
  const [sort, setSort] = React.useState<{ column: number; direction: 'ascending' | 'descending' }>()
  const visible = selectTableRows(rows, columns, filter, sort)

  return (
    <div>
      {filterable && (
        <label className="mb-3 block text-sm font-medium text-gray-700">
          Filter {label.toLowerCase()}
          <input
            type="search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Match any column"
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 font-normal"
          />
        </label>
      )}
      <p className="mb-2 text-xs text-gray-500">{visible.length} of {rows.length} rows</p>
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table aria-label={label} className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-xs uppercase text-gray-600">
            <tr>
              {columns.map((column, index) => (
                <th key={column.label} scope="col" aria-sort={sort?.column === index ? sort.direction : 'none'} className="px-3 py-3 align-top">
                  <button
                    type="button"
                    className="whitespace-nowrap hover:text-purple-700"
                    onClick={() => setSort({
                      column: index,
                      direction: sort?.column === index && sort.direction === 'ascending' ? 'descending' : 'ascending',
                    })}
                  >
                    {column.label}{sort?.column === index ? (sort.direction === 'ascending' ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {visible.map((row, index) => (
              <tr key={index} className="align-top">
                {columns.map((column) => {
                  const value = column.value(row)
                  return (
                    <td key={column.label} className="px-3 py-3">
                      {column.render ? column.render(row) : column.multiline
                        ? <pre className="max-h-48 max-w-md overflow-auto whitespace-pre-wrap break-words font-mono text-xs">{value || '—'}</pre>
                        : <span className="break-words">{value || '—'}</span>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 && <p className="px-3 py-4 text-sm text-gray-500">No matching entries.</p>}
      </div>
    </div>
  )
}

const fileColumns: Column<FileRow>[] = [
  {
    label: 'File name',
    value: (row) => [row.name, row.created && 'Created', row.updated && 'Modified', row.deleted && 'Deleted'].filter(Boolean).join(' '),
    sortValue: (row) => row.name,
    render: (row) => (
      <div>
        <span className="break-words">{row.name}</span>
        <div className="mt-1 flex flex-wrap gap-1">
          {row.created > 0 && <span className="rounded bg-green-100 px-1.5 text-xs font-medium text-green-800">Created</span>}
          {row.updated > 0 && <span className="rounded bg-blue-100 px-1.5 text-xs font-medium text-blue-800">Modified</span>}
          {row.deleted > 0 && <span className="rounded bg-red-100 px-1.5 text-xs font-medium text-red-800">Deleted</span>}
        </div>
      </div>
    ),
  },
  { label: 'Path', value: (row) => row.path, multiline: true },
  ...(['calls', 'created', 'updated', 'deleted'] as const).map((key) => ({
    label: key[0].toUpperCase() + key.slice(1),
    value: (row: FileRow) => row[key].toLocaleString(),
    sortValue: (row: FileRow) => row[key],
  })),
  ...(['added', 'removed'] as const).map((key) => ({
    label: `Lines ${key}`,
    value: (row: FileRow) => row[key] === undefined ? 'Unavailable' : `${row[key].toLocaleString()}${row.partialLines ? ' (partial)' : ''}`,
    sortValue: (row: FileRow) => row[key],
  })),
]

const toolColumns: Column<ToolRow>[] = [
  { label: 'Tool name', value: (row) => row.name },
  { label: 'Command', value: (row) => row.command, multiline: true },
  { label: 'Arguments', value: (row) => row.arguments, multiline: true },
  { label: 'Output', value: (row) => row.output, multiline: true },
  { label: 'Result / exit code', value: (row) => row.result },
]

const toolStatsColumns: Column<ToolStats>[] = [
  { label: 'Tool name', value: (row) => row.name },
  { label: 'Calls', value: (row) => row.calls.toLocaleString(), sortValue: (row) => row.calls },
  {
    label: 'Recorded result tokens',
    value: (row) => row.resultTokens === undefined
      ? 'Unavailable'
      : `${row.resultTokens.toLocaleString()}${row.measuredCalls < row.calls ? ` (${row.measuredCalls}/${row.calls} calls)` : ''}`,
    sortValue: (row) => row.resultTokens,
  },
]

export function FilesView({ session }: { session: Session }) {
  const rows = React.useMemo(() => getFileRows(session), [session])
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold text-gray-900">Files</h2>
      <p className="mb-4 text-xs text-gray-500">
        Paths come from recorded tool arguments and patches, not a filesystem scan.
        Labels and change counts cover recognized successful calls; a file can have multiple labels.
        Line counts may be partial and exclude deleted file contents.
      </p>
      <DataTable label="Files" rows={rows} columns={fileColumns} />
    </section>
  )
}

export function ToolCallsView({ session }: { session: Session }) {
  const rows = React.useMemo(() => getToolRows(session), [session])
  const stats = React.useMemo(() => getToolStats(session), [session])
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold text-gray-900">Tool calls</h2>
      <p className="mb-4 text-xs text-gray-500">Output and exit codes are shown when recorded.</p>
      <DataTable label="Tool calls" rows={rows} columns={toolColumns} />
      <h3 className="mb-2 mt-6 text-base font-semibold text-gray-900">Tool statistics</h3>
      <p className="mb-4 text-xs text-gray-500">
        Statistics cover all calls in this session, regardless of the filter. Recorded result tokens measure
        tool output only, not total model tokens spent; missing counts are unavailable.
      </p>
      <DataTable label="Tool statistics" rows={stats} columns={toolStatsColumns} filterable={false} />
    </section>
  )
}
