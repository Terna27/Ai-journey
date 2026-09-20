package handler

import (
	"errors"
	"log"
	"net/http"

	"music-api/internal/repository"
	"music-api/internal/services"
)

// AdminReportHandler serves the admin moderation queue endpoints.
// Route-level authorization (JWTAuth + RequireAdmin) happens in
// cmd/server.
type AdminReportHandler struct {
	Service *services.AdminReportService
}

func NewAdminReportHandler(
	service *services.AdminReportService,
) *AdminReportHandler {
	return &AdminReportHandler{
		Service: service,
	}
}

// ListAdminReports returns a paginated, filterable report queue.
//
// GET /api/v1/admin/reports?status=&target_type=&page=&limit=
func (h *AdminReportHandler) ListAdminReports(
	w http.ResponseWriter,
	r *http.Request,
) {
	query := r.URL.Query()

	page := parsePodcastQueryInt(
		query.Get("page"),
		1,
	)

	limit := parsePodcastQueryInt(
		query.Get("limit"),
		20,
	)

	reports, err :=
		h.Service.ListReports(
			r.Context(),
			query.Get("status"),
			query.Get("target_type"),
			page,
			limit,
		)

	if err != nil {
		writeAdminReportError(
			w,
			"ListAdminReports",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		reports,
	)
}

// parseAdminReportPathID extracts the {id} path value shared by
// the report endpoints. It writes the error response itself on
// failure.
func parseAdminReportPathID(
	w http.ResponseWriter,
	r *http.Request,
) (int64, bool) {
	id, ok :=
		parseAdminInt64PathID(
			w,
			r,
			"INVALID_REPORT_ID",
			"invalid report ID",
		)

	return id, ok
}

// GetAdminReport returns one report with reporter display fields.
//
// GET /api/v1/admin/reports/{id}
func (h *AdminReportHandler) GetAdminReport(
	w http.ResponseWriter,
	r *http.Request,
) {
	reportID, ok :=
		parseAdminReportPathID(
			w,
			r,
		)

	if !ok {
		return
	}

	report, err :=
		h.Service.GetReport(
			r.Context(),
			reportID,
		)

	if err != nil {
		writeAdminReportError(
			w,
			"GetAdminReport",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		report,
	)
}

// ReviewAdminReport moves an OPEN report into UNDER_REVIEW.
//
// POST /api/v1/admin/reports/{id}/review
func (h *AdminReportHandler) ReviewAdminReport(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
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

	reportID, ok :=
		parseAdminReportPathID(
			w,
			r,
		)

	if !ok {
		return
	}

	report, err :=
		h.Service.ReviewReport(
			r.Context(),
			actor,
			reportID,
		)

	if err != nil {
		writeAdminReportError(
			w,
			"ReviewAdminReport",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		report,
	)
}

// AdminReportResolutionRequest is the request body for closing a
// report.
type AdminReportResolutionRequest struct {
	ResolutionNote string `json:"resolution_note"`
}

// ResolveAdminReport closes a report as RESOLVED.
//
// POST /api/v1/admin/reports/{id}/resolve
func (h *AdminReportHandler) ResolveAdminReport(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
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

	reportID, ok :=
		parseAdminReportPathID(
			w,
			r,
		)

	if !ok {
		return
	}

	var req AdminReportResolutionRequest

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
		h.Service.ResolveReport(
			r.Context(),
			actor,
			reportID,
			req.ResolutionNote,
		)

	if err != nil {
		writeAdminReportError(
			w,
			"ResolveAdminReport",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		report,
	)
}

// DismissAdminReport closes a report as DISMISSED.
//
// POST /api/v1/admin/reports/{id}/dismiss
func (h *AdminReportHandler) DismissAdminReport(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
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

	reportID, ok :=
		parseAdminReportPathID(
			w,
			r,
		)

	if !ok {
		return
	}

	var req AdminReportResolutionRequest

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
		h.Service.DismissReport(
			r.Context(),
			actor,
			reportID,
			req.ResolutionNote,
		)

	if err != nil {
		writeAdminReportError(
			w,
			"DismissAdminReport",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		report,
	)
}

// writeAdminReportError maps admin report service errors to HTTP
// responses.
func writeAdminReportError(
	w http.ResponseWriter,
	operation string,
	err error,
) {
	switch {
	case errors.Is(
		err,
		repository.ErrReportNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"REPORT_NOT_FOUND",
			"report not found",
		)

	case errors.Is(
		err,
		repository.ErrReportInvalidTransition,
	):
		WriteError(
			w,
			http.StatusConflict,
			"REPORT_INVALID_TRANSITION",
			"report status transition is not allowed",
		)

	case services.IsAdminValidationError(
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
			"admin report handler: %s: %v",
			operation,
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"admin request failed",
		)
	}
}
