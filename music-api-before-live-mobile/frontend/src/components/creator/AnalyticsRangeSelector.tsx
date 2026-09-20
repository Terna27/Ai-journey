import type {
  AnalyticsRange,
} from '../../types/creatorAnalytics'

type Props = {
  value: AnalyticsRange
  onChange: (
    range: AnalyticsRange,
  ) => void
}

const options: Array<{
  value: AnalyticsRange
  label: string
}> = [
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
  { value: 'all', label: 'All time' },
]

function AnalyticsRangeSelector({
  value,
  onChange,
}: Props) {
  return (
    <div
      className="analytics-range-selector"
      aria-label="Analytics range"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={
            value === option.value
              ? 'analytics-range-button analytics-range-button-active'
              : 'analytics-range-button'
          }
          onClick={() =>
            onChange(option.value)
          }
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export default AnalyticsRangeSelector
