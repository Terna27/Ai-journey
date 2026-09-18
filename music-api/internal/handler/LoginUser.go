package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"music-api/internal/middleware"
	"music-api/internal/services"

	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"
)

type LoginUserRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type LoginUserResponse struct {
	// Token is a temporary compatibility alias for AccessToken.
	// Existing web clients can continue using it while native/mobile
	// clients adopt the production access/refresh-token contract.
	Token string `json:"token"`

	AccessToken      string    `json:"access_token"`
	RefreshToken     string    `json:"refresh_token"`
	TokenType        string    `json:"token_type"`
	AccessExpiresAt  time.Time `json:"access_expires_at"`
	RefreshExpiresAt time.Time `json:"refresh_expires_at"`

	User struct {
		ID    int    `json:"id"`
		Name  string `json:"name"`
		Email string `json:"email"`
	} `json:"user"`
}

func (h *MusicHandler) LoginUser(
	w http.ResponseWriter,
	r *http.Request,
) {
	var req LoginUserRequest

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

	req.Email = strings.ToLower(
		strings.TrimSpace(req.Email),
	)

	if req.Email == "" || req.Password == "" {
		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			"email and password are required",
		)
		return
	}

	user, err := h.UserService.GetByEmail(
		r.Context(),
		req.Email,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			WriteError(
				w,
				http.StatusUnauthorized,
				"INVALID_CREDENTIALS",
				"invalid email or password",
			)
			return
		}

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to login",
		)
		return
	}

	if err := bcrypt.CompareHashAndPassword(
		[]byte(user.PasswordHash),
		[]byte(req.Password),
	); err != nil {
		WriteError(
			w,
			http.StatusUnauthorized,
			"INVALID_CREDENTIALS",
			"invalid email or password",
		)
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
	userAgent := strings.TrimSpace(
		r.UserAgent(),
	)
	clientIP := strings.TrimSpace(
		middleware.GetClientIP(r),
	)

	sessionInput := services.CreateSessionInput{
		UserID: user.ID,
		Email:  user.Email,
	}

	if deviceName != "" {
		sessionInput.DeviceName = &deviceName
	}

	if devicePlatform != "" {
		sessionInput.DevicePlatform = &devicePlatform
	}

	if userAgent != "" {
		sessionInput.UserAgent = &userAgent
	}

	if clientIP != "" {
		sessionInput.IPAddress = &clientIP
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
			"failed to login",
		)
		return
	}

	response := LoginUserResponse{
		Token:            sessionResult.Tokens.AccessToken,
		AccessToken:      sessionResult.Tokens.AccessToken,
		RefreshToken:     sessionResult.Tokens.RefreshToken,
		TokenType:        sessionResult.Tokens.TokenType,
		AccessExpiresAt:  sessionResult.Tokens.AccessExpiresAt,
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
