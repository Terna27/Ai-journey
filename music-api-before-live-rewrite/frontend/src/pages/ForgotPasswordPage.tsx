import {
  useState,
  type FormEvent,
} from 'react'

import { Link } from 'react-router-dom'

import { forgotPassword } from '../lib/api'

function ForgotPasswordPage() {
  const [email, setEmail] =
    useState('')

  const [error, setError] =
    useState('')

  const [isSent, setIsSent] =
    useState(false)

  const [
    isSubmitting,
    setIsSubmitting,
  ] = useState(false)

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    setError('')
    setIsSubmitting(true)

    try {
      await forgotPassword({
        email: email.trim(),
      })

      // The response is the same whether or not the address
      // belongs to an account, so this state is safe to show
      // for every submission.
      setIsSent(true)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to send reset email',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className="form-page">
      <div className="form-card">
        <p className="eyebrow">
          PASSWORD RESET
        </p>

        <h2>Forgot your password?</h2>

        <p className="form-description">
          Enter the email address on
          your account and we will
          send you a link to choose
          a new password.
        </p>

        {error && (
          <div
            className="form-error"
            role="alert"
          >
            {error}
          </div>
        )}

        {isSent ? (
          <>
            <div
              className="status-message"
              role="status"
            >
              If an account exists
              for that email, a
              password reset link
              has been sent.
            </div>

            <p className="form-footer">
              The link expires in 1
              hour and can only be
              used once.
            </p>
          </>
        ) : (
          <form
            className="auth-form"
            onSubmit={handleSubmit}
          >
            <label>
              Email

              <input
                type="email"
                name="email"
                placeholder="you@example.com"
                autoComplete="email"
                value={email}
                onChange={(event) =>
                  setEmail(
                    event.target.value,
                  )
                }
                required
              />
            </label>

            <button
              type="submit"
              className="primary-button form-submit"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? 'Sending...'
                : 'Send reset link'}
            </button>
          </form>
        )}

        <p className="form-footer">
          <Link to="/login">
            Back to sign in
          </Link>
        </p>

        <p className="form-footer">
          Don't have an account?{' '}
          <Link to="/register">
            Create one
          </Link>
        </p>
      </div>
    </section>
  )
}

export default ForgotPasswordPage
