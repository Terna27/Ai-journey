package handler

import (
	"log"
	"net/http"

	"music-api/internal/services"
)

// AdminAuditHandler serves the admin audit log endpoint.
// Route-level authorization (JWTAuth + RequireAdmin) happens in
// cmd/server. The log itself is append-only and written inside the
// transactions of the audited actions.
type AdminAuditHandler struct {
	Service *services.AdminAuditService
}

func NewAdminAuditHandler(
	service *services.AdminAuditService,
) *AdminAuditHandler {
	return &AdminAuditHandler{
		Service: service,
	}
}

// ListAdminAuditEntries returns a paginated audit log.
//
// GET /api/v1/admin/audit-log?action=&target_type=&page=&limit=
func (h *AdminAuditHandler) ListAdminAuditEntries(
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

	entries, err :=
		h.Service.ListEntries(
			r.Context(),
			query.Get("action"),
			query.Get("target_type"),
			page,
			limit,
		)

	if err != nil {
		writeAdminAuditError(
			w,
			"ListAdminAuditEntries",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		entries,
	)
}

// writeAdminAuditError maps admin audit service errors to HTTP
// responses.
func writeAdminAuditError(
	w http.ResponseWriter,
	operation string,
	err error,
) {
	if services.IsAdminValidationError(
		err,
	) {
		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			err.Error(),
		)
		return
	}

	log.Printf(
		"admin audit handler: %s: %v",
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
