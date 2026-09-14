import {
  useState,
  type FormEvent,
} from 'react'

import {
  Link,
  useNavigate,
  useSearchParams,
} from 'react-router-dom'

import { APIError, resetPassword } from '../lib/api'

import PasswordField from '../components/auth/PasswordField'

function ResetPasswordPage() {
  const navigate = useNavigate()

  const [searchParams] =
    useSearchParams()

  const token =
    searchParams.get('token') ?? ''

  const [password, setPassword] =
    useState('')

  const [confirm, setConfirm] =
    useState('')

  const [error, setError] =
    useState('')

  const [
    isTokenInvalid,
    setIsTokenInvalid,
  ] = useState(false)

  const [
    isSubmitting,
    setIsSubmitting,
  ] = useState(false)

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    setError('')

    if (password !== confirm) {
      setError(
        'Passwords do not match',
      )
      return
    }

    setIsSubmitting(true)

    try {
      await resetPassword({
        token,
        new_password: password,
      })

      navigate(
        '/login',
        {
          replace: true,
          state: {
            message:
              'Your password has been changed. Sign in with your new password.',
          },
        },
      )
    } catch (err) {
      if (
        err instanceof APIError &&
        err.code ===
          'INVALID_RESET_TOKEN'
      ) {
        setIsTokenInvalid(true)
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to reset password',
        )
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!token || isTokenInvalid) {
    return (
      <section className="form-page">
        <div className="form-card">
          <p className="eyebrow">
            PASSWORD RESET
          </p>

          <h2>
            This link is no longer
            valid
          </h2>

          <p className="form-description">
            Reset links expire
            after 1 hour and can
            only be used once.
            Request a new link to
            choose a password.
          </p>

          <p className="form-footer">
            <Link to="/forgot-password">
              Request a new reset
              link
            </Link>
          </p>
        </div>
      </section>
    )
  }

  return (
    <section className="form-page">
      <div className="form-card">
        <p className="eyebrow">
          PASSWORD RESET
        </p>

        <h2>Choose a new password</h2>

        <p className="form-description">
          Your new password must
          be at least 8
          characters. After it is
          changed, your old
          password will no longer
          work.
        </p>

        {error && (
          <div
            className="form-error"
            role="alert"
          >
            {error}
          </div>
        )}

        <form
          className="auth-form"
          onSubmit={handleSubmit}
        >
          <PasswordField
            label="New password"
            name="new_password"
            placeholder="Enter a new password"
            autoComplete="new-password"
            value={password}
            onChange={(event) =>
              setPassword(
                event.target.value,
              )
            }
            required
            minLength={8}
          />

          <PasswordField
            label="Confirm password"
            name="confirm_password"
            placeholder="Re-enter your new password"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) =>
              setConfirm(
                event.target.value,
              )
            }
            required
            minLength={8}
          />

          <button
            type="submit"
            className="primary-button form-submit"
            disabled={isSubmitting}
          >
            {isSubmitting
              ? 'Changing password...'
              : 'Change password'}
          </button>
        </form>

        <p className="form-footer">
          <Link to="/login">
            Back to sign in
          </Link>
        </p>
      </div>
    </section>
  )
}

export default ResetPasswordPage
