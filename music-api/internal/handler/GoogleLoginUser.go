package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

type GoogleLoginRequest struct {
	IDToken     string `json:"id_token"`
	AllowSignup bool   `json:"allow_signup"`
	Mode        string `json:"mode"`
}

func (h *MusicHandler) GoogleLoginUser(
	w http.ResponseWriter,
	r *http.Request,
) {
	r.Body = http.MaxBytesReader(
		w,
		r.Body,
		64*1024,
	)
	defer r.Body.Close()

	var req GoogleLoginRequest

	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	if err := decoder.Decode(&req); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid request body",
		)
		return
	}

	req.IDToken =
		strings.TrimSpace(req.IDToken)

	if req.IDToken == "" {
		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			"id_token is required",
		)
		return
	}

	allowSignup := req.AllowSignup || strings.EqualFold(strings.TrimSpace(req.Mode), "signup")

	user, err :=
		h.GoogleAuthService.Authenticate(
			r.Context(),
			req.IDToken,
			allowSignup,
		)
	if err != nil {
		switch {
		case errors.Is(
			err,
			services.ErrGoogleAuthNotConfigured,
		):
			WriteError(
				w,
				http.StatusServiceUnavailable,
				"GOOGLE_AUTH_NOT_CONFIGURED",
				"google authentication is unavailable",
			)

		case errors.Is(
			err,
			services.ErrInvalidGoogleToken,
		):
			WriteError(
				w,
				http.StatusUnauthorized,
				"INVALID_GOOGLE_TOKEN",
				"google authentication failed",
			)

		case errors.Is(
			err,
			services.ErrGoogleEmailNotVerified,
		):
			WriteError(
				w,
				http.StatusUnauthorized,
				"GOOGLE_EMAIL_NOT_VERIFIED",
				"google account email is not verified",
			)

		case errors.Is(
			err,
			services.ErrGoogleAccountNotFound,
		):
			WriteError(
				w,
				http.StatusNotFound,
				"ACCOUNT_NOT_FOUND",
				"no Salem-X account found for this Google email; please create an account first",
			)

		case errors.Is(
			err,
			services.ErrGoogleAccountLinkRequired,
		):
			WriteError(
				w,
				http.StatusConflict,
				"GOOGLE_ACCOUNT_LINK_REQUIRED",
				"sign in with your existing Salem-X account before linking this Google account",
			)

		default:
			WriteError(
				w,
				http.StatusInternalServerError,
				"INTERNAL_ERROR",
				"google authentication failed",
			)
		}

		return
	}

	if user.IsSuspended {
		WriteError(
			w,
			http.StatusForbidden,
			"ACCOUNT_SUSPENDED",
			"account is suspended",
		)
		return
	}

	deviceName := strings.TrimSpace(
		r.Header.Get("X-Device-Name"),
	)

	devicePlatform := strings.TrimSpace(
		r.Header.Get("X-Device-Platform"),
	)

	userAgent :=
		strings.TrimSpace(
			r.UserAgent(),
		)

	clientIP :=
		strings.TrimSpace(
			middleware.GetClientIP(r),
		)

	sessionInput :=
		services.CreateSessionInput{
			UserID: user.ID,
			Email:  user.Email,
		}

	if deviceName != "" {
		sessionInput.DeviceName =
			&deviceName
	}

	if devicePlatform != "" {
		sessionInput.DevicePlatform =
			&devicePlatform
	}

	if userAgent != "" {
		sessionInput.UserAgent =
			&userAgent
	}

	if clientIP != "" {
		sessionInput.IPAddress =
			&clientIP
	}

	sessionResult, err :=
		h.AuthSessionService.CreateSession(
			r.Context(),
			sessionInput,
		)
	if err != nil {
		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to create session",
		)
		return
	}

	response := LoginUserResponse{
		Token: sessionResult.Tokens.AccessToken,

		AccessToken: sessionResult.Tokens.AccessToken,

		RefreshToken: sessionResult.Tokens.RefreshToken,

		TokenType: sessionResult.Tokens.TokenType,

		AccessExpiresAt: sessionResult.Tokens.AccessExpiresAt,

		RefreshExpiresAt: sessionResult.Tokens.RefreshExpiresAt,
	}

	response.User.ID = user.ID
	response.User.Name = user.Name
	response.User.Email = user.Email

	WriteJSON(
		w,
		http.StatusOK,
		response,
	)
}
