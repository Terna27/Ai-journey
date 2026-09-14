type Props = {
  label: string
  value: string | number
  detail?: string
}

function CreatorStatCard({
  label,
  value,
  detail,
}: Props) {
  return (
    <article className="creator-stat-card">
      <p className="creator-stat-label">
        {label}
      </p>

      <p className="creator-stat-value">
        {typeof value === 'number'
          ? value.toLocaleString()
          : value}
      </p>

      {detail && (
        <p className="creator-stat-detail">
          {detail}
        </p>
      )}
    </article>
  )
}

export default CreatorStatCard
