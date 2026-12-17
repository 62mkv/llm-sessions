import React from 'react'
import { BarChart3, MessageSquare, Calendar, Zap } from 'lucide-react'
import { useSessionStore } from '@/store/sessions'
import { getHarnessLabel } from '@/utils/helpers'

export const Statistics: React.FC = () => {
  const { stats } = useSessionStore()

  if (!stats) {
    return (
      <div className="rounded-lg border border-gray-200 bg-gray-50 p-8 text-center">
        <p className="text-gray-500">Load sessions to see statistics</p>
      </div>
    )
  }

  const dateRange =
    stats.oldestSession === null && stats.newestSession === null
      ? 'Unavailable'
      : `${formatSessionDate(stats.oldestSession)} – ${formatSessionDate(stats.newestSession)}`

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4">
        <StatCard
          icon={<MessageSquare className="h-6 w-6 text-purple-600" />}
          label="Total Sessions"
          value={stats.totalSessions.toString()}
        />
        <StatCard
          icon={<Zap className="h-6 w-6 text-yellow-600" />}
          label="Total Messages"
          value={stats.totalMessages.toString()}
        />
        <StatCard
          icon={<BarChart3 className="h-6 w-6 text-green-600" />}
          label="Avg Messages/Session"
          value={stats.avgMessagesPerSession.toFixed(1)}
        />
        <StatCard
          icon={<Calendar className="h-6 w-6 text-blue-600" />}
          label="Date Range"
          value={dateRange}
        />
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-4">
        <h3 className="mb-3 font-semibold text-gray-900">Sessions by Harness</h3>
        <div className="space-y-2">
          {Object.entries(stats.sessionsByHarness).map(([harness, count]) => (
            <div key={harness} className="flex items-center justify-between">
              <span className="text-sm text-gray-600">{getHarnessLabel(harness as any)}</span>
              <span className="font-semibold text-gray-900">{count}</span>
            </div>
          ))}
        </div>
      </div>

      {stats.uniqueTags.length > 0 && (
        <div className="rounded-lg border border-gray-200 bg-white p-4">
          <h3 className="mb-3 font-semibold text-gray-900">Tags</h3>
          <div className="flex flex-wrap gap-2">
            {stats.uniqueTags.map((tag) => (
              <span key={tag} className="rounded-full bg-purple-100 px-3 py-1 text-xs text-purple-800">
                {tag}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function formatSessionDate(timestamp: number | null): string {
  return timestamp === null ? 'Unknown' : new Date(timestamp).toLocaleDateString()
}

interface StatCardProps {
  icon: React.ReactNode
  label: string
  value: string
}

const StatCard: React.FC<StatCardProps> = ({ icon, label, value }) => (
  <div className="rounded-lg border border-gray-200 bg-white p-4">
    <div className="mb-2 flex items-center justify-between">
      <span className="text-xs font-medium text-gray-500">{label}</span>
      {icon}
    </div>
    <p className="text-2xl font-bold text-gray-900">{value}</p>
  </div>
)
