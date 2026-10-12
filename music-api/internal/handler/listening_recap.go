package handler

import (
	"context"
	"music-api/internal/middleware"
	"music-api/internal/repository"
	"net/http"
	"time"
	_ "time/tzdata"
)

type ListeningRecapRepo interface {
	ListeningRecap(context.Context, int, time.Time, time.Time) (repository.ListeningRecap, error)
}
type ListeningRecapHandler struct{ Repo ListeningRecapRepo }

func recapPeriod(month, zone string, now time.Time) (time.Time, time.Time, string, error) {
	if zone == "" {
		zone = "UTC"
	}
	location, err := time.LoadLocation(zone)
	if err != nil {
		return time.Time{}, time.Time{}, zone, err
	}
	if month == "" {
		month = now.In(location).Format("2006-01")
	}
	start, err := time.ParseInLocation("2006-01", month, location)
	if err != nil {
		return start, start, zone, err
	}
	if start.Year() < 2010 || start.After(time.Date(now.In(location).Year(), now.In(location).Month(), 1, 0, 0, 0, 0, location)) {
		return start, start, zone, &time.ParseError{Message: "month is outside the available range"}
	}
	return start, start.AddDate(0, 1, 0), zone, nil
}
func (h *ListeningRecapHandler) Get(w http.ResponseWriter, r *http.Request) {
	user, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		WriteError(w, 401, "AUTHENTICATION_REQUIRED", "sign in to see your recap")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	start, end, zone, err := recapPeriod(r.URL.Query().Get("month"), r.URL.Query().Get("timezone"), time.Now())
	if err != nil {
		WriteError(w, 400, "INVALID_RECAP_PERIOD", "use YYYY-MM and a valid timezone")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	result, err := h.Repo.ListeningRecap(ctx, user, start, end)
	if err != nil {
		WriteError(w, 500, "RECAP_FAILED", "unable to load your listening recap")
		return
	}
	result.Month = start.Format("2006-01")
	result.Timezone = zone
	WriteJSON(w, 200, result)
}
