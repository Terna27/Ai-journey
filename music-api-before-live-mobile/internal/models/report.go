package models

import "time"

// ReportTargetType identifies what a report is about.
type ReportTargetType string

const (
	ReportTargetUser           ReportTargetType = "USER"
	ReportTargetArtist         ReportTargetType = "ARTIST"
	ReportTargetTrack          ReportTargetType = "TRACK"
	ReportTargetRelease        ReportTargetType = "RELEASE"
	ReportTargetPodcast        ReportTargetType = "PODCAST"
	ReportTargetPodcastEpisode ReportTargetType = "PODCAST_EPISODE"
	ReportTargetLiveBroadcast  ReportTargetType = "LIVE_BROADCAST"
)

// IsValidReportTargetType reports whether value is one of the
// supported report target types.
func IsValidReportTargetType(
	value string,
) bool {
	switch value {
	case string(ReportTargetUser),
		string(ReportTargetArtist),
		string(ReportTargetTrack),
		string(ReportTargetRelease),
		string(ReportTargetPodcast),
		string(ReportTargetPodcastEpisode),
		string(ReportTargetLiveBroadcast):
		return true
	default:
		return false
	}
}

// ReportCategory classifies why content was reported.
type ReportCategory string

const (
	ReportCategorySpam          ReportCategory = "SPAM"
	ReportCategoryHarassment    ReportCategory = "HARASSMENT"
	ReportCategoryInappropriate ReportCategory = "INAPPROPRIATE_CONTENT"
	ReportCategoryCopyright     ReportCategory = "COPYRIGHT"
	ReportCategoryImpersonation ReportCategory = "IMPERSONATION"
	ReportCategoryOther         ReportCategory = "OTHER"
)

// IsValidReportCategory reports whether value is one of the
// supported report categories.
func IsValidReportCategory(
	value string,
) bool {
	switch value {
	case string(ReportCategorySpam),
		string(ReportCategoryHarassment),
		string(ReportCategoryInappropriate),
		string(ReportCategoryCopyright),
		string(ReportCategoryImpersonation),
		string(ReportCategoryOther):
		return true
	default:
		return false
	}
}

// ReportStatus is the moderation lifecycle state of a report.
//
// OPEN -> UNDER_REVIEW -> RESOLVED
//
//	\-> DISMISSED
//
// RESOLVED and DISMISSED are terminal.
type ReportStatus string

const (
	ReportStatusOpen        ReportStatus = "OPEN"
	ReportStatusUnderReview ReportStatus = "UNDER_REVIEW"
	ReportStatusResolved    ReportStatus = "RESOLVED"
	ReportStatusDismissed   ReportStatus = "DISMISSED"
)

// IsValidReportStatus reports whether value is one of the
// supported report statuses.
func IsValidReportStatus(
	value string,
) bool {
	switch value {
	case string(ReportStatusOpen),
		string(ReportStatusUnderReview),
		string(ReportStatusResolved),
		string(ReportStatusDismissed):
		return true
	default:
		return false
	}
}

// Report is a user-submitted report about a platform target.
type Report struct {
	ID int64 `json:"id"`

	ReporterUserID int `json:"reporter_user_id"`

	TargetType ReportTargetType `json:"target_type"`
	TargetID   string           `json:"target_id"`

	Category    ReportCategory `json:"category"`
	Description string         `json:"description"`

	Status ReportStatus `json:"status"`

	ReviewedBy *int `json:"reviewed_by,omitempty"`

	ResolutionNote *string `json:"resolution_note,omitempty"`

	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

// AdminReportSummary is a report row in the admin moderation
// queue, enriched with the reporter's account display fields.
type AdminReportSummary struct {
	Report

	ReporterName  string `json:"reporter_name"`
	ReporterEmail string `json:"reporter_email"`
}

// AdminReportListFilters describes the query parameters accepted
// by the admin report listing.
type AdminReportListFilters struct {
	Status     string
	TargetType string
	Page       int
	Limit      int
}

// AdminReportList is the paginated admin report queue response.
type AdminReportList struct {
	Reports []AdminReportSummary `json:"reports"`
	Total   int64                `json:"total"`
	Page    int                  `json:"page"`
	Limit   int                  `json:"limit"`
}
