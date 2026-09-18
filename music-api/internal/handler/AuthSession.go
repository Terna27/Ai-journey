package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

type RefreshSessionRequest struct {
	RefreshToken string `json:"refresh_token"`
}

type RefreshSessionResponse struct {
	AccessToken      string `json:"access_token"`
	RefreshToken     string `json:"refresh_token"`
	TokenType        string `json:"token_type"`
	AccessExpiresAt  any    `json:"access_expires_at"`
	RefreshExpiresAt any    `json:"refresh_expires_at"`
}

type LogoutRequest struct {
	RefreshToken string `json:"refresh_token"`
}

func (h *MusicHandler) RefreshSession(
	w http.ResponseWriter,
	r *http.Request,
) {
	var req RefreshSessionRequest

	r.Body = http.MaxBytesReader(
		w,
		r.Body,
		16<<10,
	)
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

	req.RefreshToken = strings.TrimSpace(
		req.RefreshToken,
	)

	if req.RefreshToken == "" {
		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			"refresh_token is required",
		)
		return
	}

	result, err := h.AuthSessionService.Refresh(
		r.Context(),
		req.RefreshToken,
	)
	if err != nil {
		if errors.Is(
			err,
			services.ErrRefreshTokenInvalid,
		) {
			WriteError(
				w,
				http.StatusUnauthorized,
				"INVALID_REFRESH_TOKEN",
				"refresh token is invalid or expired",
			)
			return
		}

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to refresh session",
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]any{
			"access_token":       result.Tokens.AccessToken,
			"refresh_token":      result.Tokens.RefreshToken,
			"token_type":         result.Tokens.TokenType,
			"access_expires_at":  result.Tokens.AccessExpiresAt,
			"refresh_expires_at": result.Tokens.RefreshExpiresAt,
		},
	)
}

func (h *MusicHandler) Logout(
	w http.ResponseWriter,
	r *http.Request,
) {
	var req LogoutRequest

	r.Body = http.MaxBytesReader(
		w,
		r.Body,
		16<<10,
	)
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

	if err := h.AuthSessionService.Logout(
		r.Context(),
		req.RefreshToken,
	); err != nil {
		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to logout",
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]string{
			"message": "logged out successfully",
		},
	)
}

func (h *MusicHandler) LogoutAll(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok := middleware.UserIDFromContext(
		r.Context(),
	)
	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"user authentication is required",
		)
		return
	}

	_, err := h.AuthSessionService.LogoutAll(
		r.Context(),
		userID,
	)
	if err != nil {
		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to logout all sessions",
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]string{
			"message": "all sessions logged out successfully",
		},
	)
}
