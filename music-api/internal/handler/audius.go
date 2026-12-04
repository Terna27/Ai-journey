package handler

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

const audiusAPI = "https://api.audius.co/v1"

var (
	audiusTrackID        = regexp.MustCompile("^[a-zA-Z0-9]{1,32}$")
	errAudiusUnavailable = errors.New("Audius track unavailable")
)

type audiusApprovedTrack struct {
	ID              string `json:"id"`
	CopyrightNotice string `json:"copyright_notice"`
}

type audiusDiscoveryTrack struct {
	ID              string `json:"id"`
	Title           string `json:"title"`
	Artist          string `json:"artist"`
	ArtworkURL      string `json:"artwork_url"`
	TrackURL        string `json:"track_url"`
	CopyrightNotice string `json:"copyright_notice"`
}

// AudiusDiscovery serves a curated, on-demand music shelf.
type AudiusDiscovery struct {
	tracks []audiusApprovedTrack
	apiKey string
	apiURL string
	client *http.Client
}

// NewAudiusDiscovery accepts a reviewed list of default-license Audius tracks.
func NewAudiusDiscovery(trackJSON, apiKey string) (*AudiusDiscovery, error) {
	discovery := &AudiusDiscovery{
		apiKey: strings.TrimSpace(apiKey),
		apiURL: audiusAPI,
		client: &http.Client{
			Timeout: 5 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}

	if strings.TrimSpace(trackJSON) == "" {
		return discovery, nil
	}
	if err := json.Unmarshal([]byte(trackJSON), &discovery.tracks); err != nil {
		return nil, fmt.Errorf("parse AUDIUS_DISCOVERY_TRACKS: %w", err)
	}
	if len(discovery.tracks) > 12 {
		return nil, errors.New("AUDIUS_DISCOVERY_TRACKS must contain at most 12 tracks")
	}

	seen := make(map[string]bool, len(discovery.tracks))
	for _, track := range discovery.tracks {
		if !audiusTrackID.MatchString(track.ID) || seen[track.ID] || strings.TrimSpace(track.CopyrightNotice) == "" {
			return nil, errors.New("AUDIUS_DISCOVERY_TRACKS needs unique track IDs and a copyright notice per track")
		}
		seen[track.ID] = true
	}
	return discovery, nil
}

func (d *AudiusDiscovery) List(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")

	results := make([]audiusDiscoveryTrack, len(d.tracks))
	failures := make([]bool, len(d.tracks))
	var pending sync.WaitGroup
	for index, approved := range d.tracks {
		pending.Go(func() {
			track, err := d.fetchTrack(r.Context(), approved)
			if err != nil {
				failures[index] = !errors.Is(err, errAudiusUnavailable)
				return
			}
			results[index] = track
		})
	}
	pending.Wait()

	tracks := make([]audiusDiscoveryTrack, 0, len(results))
	for _, track := range results {
		if track.ID != "" {
			tracks = append(tracks, track)
		}
	}
	if len(tracks) == 0 {
		for _, failed := range failures {
			if failed {
				WriteError(w, http.StatusBadGateway, "AUDIUS_UNAVAILABLE", "Audius discovery is temporarily unavailable.")
				return
			}
		}
	}
	WriteJSON(w, http.StatusOK, struct {
		Tracks []audiusDiscoveryTrack `json:"tracks"`
	}{Tracks: tracks})
}

func (d *AudiusDiscovery) Stream(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	id := r.PathValue("id")
	for _, approved := range d.tracks {
		if approved.ID != id {
			continue
		}
		if _, err := d.fetchTrack(r.Context(), approved); err != nil {
			if !errors.Is(err, errAudiusUnavailable) {
				WriteError(w, http.StatusBadGateway, "AUDIUS_UNAVAILABLE", "Audius is temporarily unavailable.")
				return
			}
			break
		}
		// The player follows the public Audius stream URL, preserving Range
		// requests. Salem-X never stores or proxies the audio or exposes its key.
		http.Redirect(w, r, audiusAPI+"/tracks/"+approved.ID+"/stream", http.StatusTemporaryRedirect)
		return
	}
	WriteError(w, http.StatusNotFound, "AUDIUS_TRACK_UNAVAILABLE", "This Audius track is unavailable.")
}

func (d *AudiusDiscovery) fetchTrack(ctx context.Context, approved audiusApprovedTrack) (audiusDiscoveryTrack, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, d.apiURL+"/tracks/"+approved.ID, nil)
	if err != nil {
		return audiusDiscoveryTrack{}, err
	}
	if d.apiKey != "" {
		req.Header.Set("X-API-Key", d.apiKey)
	}
	req.Header.Set("Accept", "application/json")
	resp, err := d.client.Do(req)
	if err != nil {
		return audiusDiscoveryTrack{}, err
	}
	defer resp.Body.Close()

	switch resp.StatusCode {
	case http.StatusForbidden, http.StatusNotFound, http.StatusGone:
		return audiusDiscoveryTrack{}, errAudiusUnavailable
	case http.StatusOK:
	default:
		return audiusDiscoveryTrack{}, fmt.Errorf("Audius status %d", resp.StatusCode)
	}

	var payload struct {
		Data struct {
			ID          string `json:"id"`
			Title       string `json:"title"`
			Permalink   string `json:"permalink"`
			License     string `json:"license"`
			Streamable  bool   `json:"is_streamable"`
			Unlisted    bool   `json:"is_unlisted"`
			Deleted     bool   `json:"is_delete"`
			StreamGated bool   `json:"is_stream_gated"`
			Available   *bool  `json:"is_available"`
			Artwork     struct {
				Medium string `json:"480x480"`
			} `json:"artwork"`
			User struct {
				Name string `json:"name"`
			} `json:"user"`
			Access struct {
				Stream bool `json:"stream"`
			} `json:"access"`
		} `json:"data"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 512*1024)).Decode(&payload); err != nil {
		return audiusDiscoveryTrack{}, err
	}

	track := payload.Data
	if track.ID != approved.ID || !track.Streamable || !track.Access.Stream ||
		track.Unlisted || track.Deleted || track.StreamGated || track.License != "" ||
		(track.Available != nil && !*track.Available) ||
		strings.TrimSpace(track.Title) == "" || strings.TrimSpace(track.User.Name) == "" {
		return audiusDiscoveryTrack{}, errAudiusUnavailable
	}
	permalink, err := url.Parse(track.Permalink)
	if err != nil || permalink.IsAbs() || permalink.Host != "" || !strings.HasPrefix(permalink.Path, "/") {
		return audiusDiscoveryTrack{}, errAudiusUnavailable
	}
	artworkURL := track.Artwork.Medium
	artwork, err := url.Parse(artworkURL)
	if err != nil || artwork.Scheme != "https" || artwork.Host == "" {
		artworkURL = ""
	}

	return audiusDiscoveryTrack{
		ID: approved.ID, Title: track.Title, Artist: track.User.Name,
		ArtworkURL: artworkURL, TrackURL: (&url.URL{Scheme: "https", Host: "audius.co", Path: permalink.Path}).String(),
		CopyrightNotice: approved.CopyrightNotice,
	}, nil
}
