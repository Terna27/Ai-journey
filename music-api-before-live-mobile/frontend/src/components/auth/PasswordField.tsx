import {
  useState,
  type InputHTMLAttributes,
} from 'react'

type PasswordFieldProps =
  InputHTMLAttributes<HTMLInputElement> & {
    label: string
  }

// PasswordField is a password input with a visibility toggle.
// The password is always hidden by default; the toggle button
// uses inline SVG eye icons (no icon library) and exposes the
// same label structure as the other auth form fields.
function PasswordField({
  label,
  id,
  ...inputProps
}: PasswordFieldProps) {
  const [
    isVisible,
    setIsVisible,
  ] = useState(false)

  const inputID =
    id ?? inputProps.name ?? 'password'

  return (
    <label htmlFor={inputID}>
      {label}

      <span className="password-field">
        <input
          {...inputProps}
          id={inputID}
          type={
            isVisible
              ? 'text'
              : 'password'
          }
        />

        <button
          type="button"
          className="password-toggle"
          aria-label={
            isVisible
              ? 'Hide password'
              : 'Show password'
          }
          aria-pressed={isVisible}
          onClick={() =>
            setIsVisible(
              (visible) =>
                !visible,
            )
          }
        >
          {isVisible ? (
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
              <line x1="1" y1="1" x2="23" y2="23" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          )}
        </button>
      </span>
    </label>
  )
}

export default PasswordField
