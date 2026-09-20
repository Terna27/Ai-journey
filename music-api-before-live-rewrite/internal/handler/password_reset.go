package handler

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"

	"music-api/internal/services"
)

type ForgotPasswordRequest struct {
	Email string `json:"email"`
}

type ResetPasswordRequest struct {
	Token       string `json:"token"`
	NewPassword string `json:"new_password"`
}

// ForgotPassword starts the password recovery flow.
//
// The response is deliberately identical whether or not the
// email address belongs to an account, so the endpoint cannot
// be used to discover accounts.
//
// POST /api/v1/auth/forgot-password
func (h *MusicHandler) ForgotPassword(
	w http.ResponseWriter,
	r *http.Request,
) {
	var req ForgotPasswordRequest

	defer r.Body.Close()

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		var maxBytesErr *http.MaxBytesError

		if errors.As(err, &maxBytesErr) {
			WriteError(
				w,
				http.StatusRequestEntityTooLarge,
				"REQUEST_TOO_LARGE",
				"request body is too large",
			)
			return
		}

		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid request body",
		)
		return
	}

	email := strings.ToLower(
		strings.TrimSpace(req.Email),
	)

	if email == "" {
		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			"email is required",
		)
		return
	}

	if err := h.PasswordResetService.RequestReset(
		r.Context(),
		email,
	); err != nil {
		if errors.Is(
			err,
			services.ErrUserEmailRequired,
		) {
			WriteError(
				w,
				http.StatusBadRequest,
				"VALIDATION_ERROR",
				"email is required",
			)
			return
		}

		log.Printf(
			"ForgotPassword failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to process password reset request",
		)
		return
	}

	// Generic outcome for existing and nonexistent addresses
	// alike.
	WriteJSON(
		w,
		http.StatusOK,
		map[string]string{
			"message": "if an account exists for that email, a password reset link has been sent",
		},
	)
}

// ResetPassword consumes a valid one-time reset token and sets
// a new password.
//
// POST /api/v1/auth/reset-password
func (h *MusicHandler) ResetPassword(
	w http.ResponseWriter,
	r *http.Request,
) {
	var req ResetPasswordRequest

	defer r.Body.Close()

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		var maxBytesErr *http.MaxBytesError

		if errors.As(err, &maxBytesErr) {
			WriteError(
				w,
				http.StatusRequestEntityTooLarge,
				"REQUEST_TOO_LARGE",
				"request body is too large",
			)
			return
		}

		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid request body",
		)
		return
	}

	if err := h.PasswordResetService.ResetPassword(
		r.Context(),
		req.Token,
		req.NewPassword,
	); err != nil {
		switch {
		case errors.Is(
			err,
			services.ErrResetTokenInvalid,
		):
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_RESET_TOKEN",
				"password reset link is invalid or expired",
			)

		case errors.Is(
			err,
			services.ErrUserPasswordRequired,
		),
			errors.Is(
				err,
				services.ErrUserPasswordTooShort,
			):
			WriteError(
				w,
				http.StatusBadRequest,
				"VALIDATION_ERROR",
				err.Error(),
			)

		default:
			log.Printf(
				"ResetPassword failed: %v",
				err,
			)

			WriteError(
				w,
				http.StatusInternalServerError,
				"INTERNAL_ERROR",
				"failed to reset password",
			)
		}

		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]string{
			"message": "password has been changed successfully",
		},
	)
}
