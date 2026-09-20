import { useState } from 'react'

import { useAuth } from '../../context/AuthContext'

import {
  createReport,
} from '../../lib/api'

import type {
  ReportCategory,
  ReportTargetType,
} from '../../types/admin'

const REPORT_CATEGORIES: Array<{
  value: ReportCategory
  label: string
}> = [
  {
    value: 'SPAM',
    label: 'Spam',
  },
  {
    value: 'HARASSMENT',
    label: 'Harassment',
  },
  {
    value: 'INAPPROPRIATE_CONTENT',
    label: 'Inappropriate content',
  },
  {
    value: 'COPYRIGHT',
    label: 'Copyright violation',
  },
  {
    value: 'IMPERSONATION',
    label: 'Impersonation',
  },
  {
    value: 'OTHER',
    label: 'Other',
  },
]

const MIN_DESCRIPTION_LENGTH = 10

type ReportButtonProps = {
  targetType: ReportTargetType
  targetID: string | number
}

// ReportButton lets a signed-in user report a piece of content to
// the moderation queue. The report goes to POST /api/v1/me/reports,
// which validates the target and rate-limits submissions.
function ReportButton({
  targetType,
  targetID,
}: ReportButtonProps) {
  const { token } = useAuth()

  const [isOpen, setIsOpen] =
    useState(false)

  const [category, setCategory] =
    useState<ReportCategory>(
      'SPAM',
    )

  const [
    description,
    setDescription,
  ] = useState('')

  const [
    isSubmitting,
    setIsSubmitting,
  ] = useState(false)

  const [error, setError] =
    useState('')

  const [isDone, setIsDone] =
    useState(false)

  if (!token) {
    return null
  }

  const accessToken = token

  async function handleSubmit() {
    if (
      isSubmitting ||
      description.trim().length <
        MIN_DESCRIPTION_LENGTH
    ) {
      return
    }

    try {
      setIsSubmitting(true)
      setError('')

      await createReport(
        accessToken,
        {
          target_type: targetType,
          target_id: String(
            targetID,
          ),
          category,
          description:
            description.trim(),
        },
      )

      setIsDone(true)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to submit report',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isDone) {
    return (
      <span className="report-button-done">
        Report submitted. Thank you.
      </span>
    )
  }

  if (!isOpen) {
    return (
      <button
        type="button"
        className="report-button"
        onClick={() =>
          setIsOpen(true)
        }
      >
        Report
      </button>
    )
  }

  return (
    <div className="report-form">
      <select
        className="admin-select"
        aria-label="Report category"
        value={category}
        onChange={(
          event,
        ) =>
          setCategory(
            event.target
              .value as ReportCategory,
          )
        }
      >
        {REPORT_CATEGORIES.map(
          (option) => (
            <option
              key={option.value}
              value={option.value}
            >
              {option.label}
            </option>
          ),
        )}
      </select>

      <textarea
        className="admin-reason-input"
        rows={3}
        maxLength={2000}
        placeholder={`Describe the problem (at least ${MIN_DESCRIPTION_LENGTH} characters)...`}
        value={description}
        onChange={(
          event,
        ) =>
          setDescription(
            event.target.value,
          )
        }
      />

      {error && (
        <p className="report-form-error">
          {error}
        </p>
      )}

      <div className="admin-reason-actions">
        <button
          type="button"
          className="admin-button is-danger"
          disabled={
            isSubmitting ||
            description.trim()
              .length <
              MIN_DESCRIPTION_LENGTH
          }
          onClick={() =>
            void handleSubmit()
          }
        >
          {isSubmitting
            ? 'Submitting...'
            : 'Submit Report'}
        </button>

        <button
          type="button"
          className="admin-button"
          disabled={
            isSubmitting
          }
          onClick={() => {
            setIsOpen(false)
            setError('')
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

export default ReportButton
