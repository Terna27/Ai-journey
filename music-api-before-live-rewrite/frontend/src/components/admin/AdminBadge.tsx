type AdminBadgeTone =
  | 'ok'
  | 'warn'
  | 'danger'
  | 'neutral'

type AdminBadgeProps = {
  tone: AdminBadgeTone
  children: string
}

// AdminBadge is the small status pill used across the admin tables.
function AdminBadge({
  tone,
  children,
}: AdminBadgeProps) {
  return (
    <span
      className={`admin-badge tone-${tone}`}
    >
      {children}
    </span>
  )
}

export default AdminBadge
