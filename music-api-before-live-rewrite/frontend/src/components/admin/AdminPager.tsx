type AdminPagerProps = {
  page: number
  limit: number
  total: number

  onPageChange: (
    nextPage: number,
  ) => void
}

// AdminPager renders the shared prev/next pagination footer for
// admin listings.
function AdminPager({
  page,
  limit,
  total,
  onPageChange,
}: AdminPagerProps) {
  const totalPages = Math.max(
    1,
    Math.ceil(total / limit),
  )

  const from =
    total === 0
      ? 0
      : (page - 1) * limit + 1

  const to = Math.min(
    page * limit,
    total,
  )

  return (
    <footer className="admin-pager">
      <span className="admin-pager-info">
        {from}–{to} of {total}
      </span>

      <div className="admin-pager-controls">
        <button
          type="button"
          className="admin-pager-button"
          disabled={page <= 1}
          onClick={() =>
            onPageChange(page - 1)
          }
        >
          Previous
        </button>

        <span className="admin-pager-info">
          Page {page} of {totalPages}
        </span>

        <button
          type="button"
          className="admin-pager-button"
          disabled={page >= totalPages}
          onClick={() =>
            onPageChange(page + 1)
          }
        >
          Next
        </button>
      </div>
    </footer>
  )
}

export default AdminPager
