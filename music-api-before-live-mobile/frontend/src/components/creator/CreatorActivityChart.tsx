import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

type ActivityPoint = {
  date: string
  [key: string]: string | number
}

type ActivitySeries = {
  key: string
  label: string
}

type CreatorActivityChartProps = {
  title: string
  eyebrow?: string
  description?: string
  data?: ActivityPoint[] | null
  series: ActivitySeries[]
  emptyTitle?: string
  emptyMessage?: string
}

function formatChartDate(value: string) {
  const date = new Date(`${value}T00:00:00`)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return date.toLocaleDateString(
    undefined,
    {
      month: 'short',
      day: 'numeric',
    },
  )
}

function CreatorActivityChart({
  title,
  eyebrow = 'ACTIVITY',
  description,
  data,
  series,
  emptyTitle = 'No activity yet',
  emptyMessage =
    'Activity will appear here when data becomes available.',
}: CreatorActivityChartProps) {
  const safeData = Array.isArray(data)
    ? data
    : []

  if (safeData.length === 0) {
    return (
      <section className="content-panel creator-activity-panel">
        <p className="eyebrow">
          {eyebrow}
        </p>

        <h3>{emptyTitle}</h3>

        <p className="creator-muted">
          {emptyMessage}
        </p>
      </section>
    )
  }

  const chartData = safeData.map(
    (point) => ({
      ...point,
      displayDate:
        formatChartDate(point.date),
    }),
  )

  return (
    <section className="content-panel creator-activity-panel">
      <div className="creator-section-heading">
        <div>
          <p className="eyebrow">
            {eyebrow}
          </p>

          <h3>{title}</h3>

          {description && (
            <p className="creator-muted">
              {description}
            </p>
          )}
        </div>

        <span className="creator-muted">
          {safeData.length}{' '}
          data point
          {safeData.length === 1
            ? ''
            : 's'}
        </span>
      </div>

      <div
        className="creator-line-chart"
        role="img"
        aria-label={`${title} activity graph`}
      >
        <ResponsiveContainer
          width="100%"
          height="100%"
        >
          <LineChart
            data={chartData}
            margin={{
              top: 12,
              right: 12,
              bottom: 4,
              left: -12,
            }}
          >
            <CartesianGrid
              stroke="currentColor"
              strokeOpacity={0.08}
              vertical={false}
            />

            <XAxis
              dataKey="displayDate"
              tick={{
                fill: 'currentColor',
                fontSize: 12,
              }}
              tickLine={false}
              axisLine={false}
              minTickGap={24}
            />

            <YAxis
              allowDecimals={false}
              tick={{
                fill: 'currentColor',
                fontSize: 12,
              }}
              tickLine={false}
              axisLine={false}
              width={48}
            />

            <Tooltip
              labelFormatter={(label) =>
                String(label)
              }
              formatter={(
                value,
                name,
              ) => [
                Number(
                  value ?? 0,
                ).toLocaleString(),
                String(name),
              ]}
              contentStyle={{
                background:
                  'rgba(18, 18, 18, 0.96)',
                border:
                  '1px solid rgba(255,255,255,0.12)',
                borderRadius: '12px',
              }}
              labelStyle={{
                color: '#ffffff',
              }}
            />

            {series.length > 1 && (
              <Legend />
            )}

            {series.map(
              (item, index) => (
                <Line
                  key={item.key}
                  type="monotone"
                  dataKey={item.key}
                  name={item.label}
                  stroke="currentColor"
                  strokeOpacity={
                    index === 0
                      ? 0.95
                      : Math.max(
                          0.45,
                          0.75 -
                            index *
                              0.12,
                        )
                  }
                  strokeWidth={
                    index === 0
                      ? 3
                      : 2
                  }
                  dot={false}
                  activeDot={{
                    r: 5,
                  }}
                />
              ),
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

export default CreatorActivityChart
