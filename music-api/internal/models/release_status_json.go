package models

import (
	"encoding/json"
	"time"
)

// MarshalJSON ensures catalog_status is derived at response time instead of
// being persisted or manually populated by every repository/service caller.
func (r Release) MarshalJSON() ([]byte, error) {
	type releaseAlias Release

	resolved := r.WithCatalogStatus(
		time.Now(),
	)

	return json.Marshal(
		releaseAlias(resolved),
	)
}
