package models

type HomeRecommendation struct {
	Mode string `json:"mode"`

	Title string `json:"title"`

	Subtitle string `json:"subtitle"`

	Anchor *Music `json:"anchor,omitempty"`

	Tracks []Music `json:"tracks"`
}
