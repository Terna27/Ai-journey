import { useState } from 'react'

type ModerationActionsProps = {
  isModerated: boolean
  isPending: boolean

  onHide: (reason: string) => void
  onRestore: () => void
}

// ModerationActions renders the reversible hide/restore controls
// shared by every admin content listing. Hiding expands an inline
// reason form so the action is always deliberate; restoring is a
// single click because it only re-exposes original content.
function ModerationActions({
  isModerated,
  isPending,
  onHide,
  onRestore,
}: ModerationActionsProps) {
  const [
    isComposingReason,
    setIsComposingReason,
  ] = useState(false)

  const [reason, setReason] =
    useState('')

  if (isModerated) {
    return (
      <button
        type="button"
        className="admin-button"
        disabled={isPending}
        onClick={onRestore}
      >
        {isPending
          ? 'Working...'
          : 'Restore'}
      </button>
    )
  }

  if (!isComposingReason) {
    return (
      <button
        type="button"
        className="admin-button is-danger"
        disabled={isPending}
        onClick={() =>
          setIsComposingReason(true)
        }
      >
        Hide
      </button>
    )
  }

  return (
    <div className="admin-reason-form">
      <textarea
        className="admin-reason-input"
        rows={2}
        maxLength={500}
        placeholder="Reason (stored in the audit log, max 500 characters)"
        value={reason}
        onChange={(
          event,
        ) =>
          setReason(
            event.target.value,
          )
        }
      />

      <div className="admin-reason-actions">
        <button
          type="button"
          className="admin-button is-danger"
          disabled={isPending}
          onClick={() => {
            onHide(reason.trim())
            setIsComposingReason(false)
            setReason('')
          }}
        >
          Confirm Hide
        </button>

        <button
          type="button"
          className="admin-button"
          disabled={isPending}
          onClick={() => {
            setIsComposingReason(false)
            setReason('')
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

export default ModerationActions
