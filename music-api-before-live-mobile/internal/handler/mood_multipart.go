package handler

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"music-api/internal/services"
)

func parseMultipartMoodIDs(
	r *http.Request,
) ([]int64, error) {
	if r.MultipartForm == nil {
		return nil,
			services.ErrInvalidMoodSelection
	}

	values :=
		r.MultipartForm.Value["mood_ids"]

	if len(values) < 1 ||
		len(values) > 5 {
		return nil,
			services.ErrInvalidMoodSelection
	}

	result := make(
		[]int64,
		0,
		len(values),
	)

	seen :=
		make(map[int64]struct{})

	for _, raw := range values {
		raw = strings.TrimSpace(raw)

		id, err :=
			strconv.ParseInt(
				raw,
				10,
				64,
			)

		if err != nil ||
			id < 1 {
			return nil,
				services.ErrInvalidMoodSelection
		}

		if _, exists := seen[id]; exists {
			return nil,
				services.ErrInvalidMoodSelection
		}

		seen[id] = struct{}{}

		result = append(
			result,
			id,
		)
	}

	return result, nil
}

func writeMoodSelectionError(
	w http.ResponseWriter,
	err error,
) bool {
	if !errors.Is(
		err,
		services.ErrInvalidMoodSelection,
	) {
		return false
	}

	WriteError(
		w,
		http.StatusBadRequest,
		"INVALID_MOOD_SELECTION",
		"choose between 1 and 5 valid moods",
	)

	return true
}
