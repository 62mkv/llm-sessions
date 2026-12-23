import React from 'react'
import { useSessionStore } from '@/store/sessions'
import { buildSessionChart, formatChartDay } from '@/utils/session-chart'

export const SessionChart: React.FC = () => {
  const sessions = useSessionStore((state) => state.filteredSessions)
  const loading = useSessionStore((state) => state.loading)
  const [metric, setMetric] = React.useState<'sessions' | 'tokens'>('sessions')
  const chart = React.useMemo(() => buildSessionChart(sessions), [sessions])
  const chartRef = React.useRef<HTMLDivElement>(null)
  const [chartWidth, setChartWidth] = React.useState(0)
  const max = chart.buckets.reduce((largest, bucket) => Math.max(largest, bucket[metric]), 0)

  React.useEffect(() => {
    const element = chartRef.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setChartWidth(entry.contentRect.width))
    observer.observe(element)
    return () => observer.disconnect()
  }, [chart.buckets.length])

  const labelCount = Math.min(chart.buckets.length, Math.max(1, Math.floor(chartWidth / 100)))
  const labelIndexes = Array.from({ length: labelCount }, (_, index) =>
    labelCount === 1 ? 0 : Math.round((index * (chart.buckets.length - 1)) / (labelCount - 1))
  )
  const showValues = chartWidth / chart.buckets.length >= 36

  return (
    <section className="mb-6 rounded-lg border border-gray-200 bg-white p-4" aria-labelledby="session-chart-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="session-chart-title" className="font-semibold text-gray-900">Activity over time</h2>
          <p className="mt-1 text-xs text-gray-500">
            {chart.period === 'day' ? 'Daily' : 'Weekly (Monday start)'} · Grouped by session start date
          </p>
        </div>
        <fieldset className="flex gap-4 text-sm text-gray-700">
          <legend className="sr-only">Chart metric</legend>
          <label className="flex items-center gap-1">
            <input type="radio" name="chart-metric" checked={metric === 'sessions'} onChange={() => setMetric('sessions')} />
            Sessions
          </label>
          <label className="flex items-center gap-1">
            <input type="radio" name="chart-metric" checked={metric === 'tokens'} onChange={() => setMetric('tokens')} />
            Tokens
          </label>
        </fieldset>
      </div>
      {chart.buckets.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-500">
          {loading ? 'Loading sessions...' : 'No sessions with a valid start date to chart.'}
        </p>
      ) : (
        <div ref={chartRef} className="mt-4">
          <div className="flex items-end border-b border-gray-300">
            {chart.buckets.map((bucket) => {
              const date = formatChartDay(bucket.day)
              const value = bucket[metric]
              const description = `${chart.period === 'week' ? 'Week of ' : ''}${date}: ${value.toLocaleString()} ${metric}`
              return (
                <div key={bucket.day} className="flex min-w-0 flex-1 flex-col items-center" title={description} role="img" aria-label={description} tabIndex={0}>
                  {showValues && <span className="text-xs text-gray-600">{value.toLocaleString(undefined, { notation: 'compact' })}</span>}
                  <div className="flex h-32 w-full items-end justify-center">
                    <div className="w-4/5 max-w-[2.5rem] rounded-t bg-purple-500" style={{ height: `${max ? (value / max) * 100 : 0}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
          <div className="relative mt-1 h-8" aria-hidden="true">
            {labelIndexes.map((index) => (
              <span
                key={chart.buckets[index].day}
                className="absolute w-20 -translate-x-1/2 text-center text-xs leading-tight text-gray-500"
                style={{ left: `clamp(2.5rem, ${((index + 0.5) / chart.buckets.length) * 100}%, calc(100% - 2.5rem))` }}
              >
                {formatChartDay(chart.buckets[index].day)}
              </span>
            ))}
          </div>
        </div>
      )}
      {metric === 'tokens' && (
        <p className="mt-3 text-xs text-gray-500">
          Recorded input, output and cache tokens are attributed to the session start date and may be incomplete.
          {' '}{chart.buckets.reduce((sum, bucket) => sum + bucket.measuredSessions, 0)} of {chart.buckets.reduce((sum, bucket) => sum + bucket.sessions, 0)} dated sessions have recorded token usage.
        </p>
      )}
      {chart.omitted > 0 && (
        <p className="mt-2 text-xs text-gray-500">{chart.omitted} sessions omitted because their start date is unavailable.</p>
      )}
    </section>
  )
}
