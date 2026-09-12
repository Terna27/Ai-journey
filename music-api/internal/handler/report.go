package handler

import (
	"errors"
	"log"
	"net/http"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

// ReportHandler serves the user-facing report submission endpoint.
// Route-level authorization (JWTAuth + RequireVerifiedUser)
// happens in cmd/server.
type ReportHandler struct {
	Service *services.ReportService
}

func NewReportHandler(
	service *services.ReportService,
) *ReportHandler {
	return &ReportHandler{
		Service: service,
	}
}

// CreateReportRequest is the request body for filing a report.
type CreateReportRequest struct {
	TargetType  string `json:"target_type"`
	TargetID    string `json:"target_id"`
	Category    string `json:"category"`
	Description string `json:"description"`
}

// CreateReport files a report about a platform target. The target
// must exist; the reporter is the authenticated user.
//
// POST /api/v1/me/reports
func (h *ReportHandler) CreateReport(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		middleware.UserIDFromContext(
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

	var req CreateReportRequest

	if err := decodePodcastJSON(
		r,
		&req,
	); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid request body",
		)
		return
	}

	report, err :=
		h.Service.CreateReport(
			r.Context(),
			userID,
			req.TargetType,
			req.TargetID,
			req.Category,
			req.Description,
		)

	if err != nil {
		writeReportError(
			w,
			"CreateReport",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusCreated,
		report,
	)
}

// writeReportError maps report service errors to HTTP responses.
func writeReportError(
	w http.ResponseWriter,
	operation string,
	err error,
) {
	switch {
	case errors.Is(
		err,
		services.ErrReportTargetNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"REPORT_TARGET_NOT_FOUND",
			"reported target not found",
		)

	case errors.Is(
		err,
		services.ErrReportRateLimited,
	):
		WriteError(
			w,
			http.StatusTooManyRequests,
			"REPORT_RATE_LIMITED",
			"too many reports submitted recently; try again later",
		)

	case services.IsReportValidationError(
		err,
	):
		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			err.Error(),
		)

	default:
		log.Printf(
			"report handler: %s: %v",
			operation,
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to file report",
		)
	}
}
