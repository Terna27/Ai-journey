package services

import (
	"archive/zip"
	"errors"
	"fmt"
	"io"
	"strings"

	"music-api/internal/models"
)

var (
	ErrAdminCatalogImportArchiveInvalid = errors.New(
		"verified catalog import archive is invalid",
	)

	ErrAdminCatalogImportArchiveEntryNotFound = errors.New(
		"catalog import archive entry not found",
	)

	ErrAdminCatalogImportReleaseNotFound = errors.New(
		"catalog import manifest release not found",
	)
)

// VerifiedCatalogImportArchive is the read-only execution view over a
// previously verified catalog ZIP.
//
// It does not extract files, mutate the database, upload media, or publish
// releases. ZIP entries are opened as streams only when the execution engine
// needs them.
type VerifiedCatalogImportArchive struct {
	manifest models.CatalogManifest

	entries map[string]*zip.File

	releases map[string]models.CatalogManifestRelease
}

// OpenVerifiedCatalogImportArchive creates the safe execution view over a
// package that has already passed size, SHA-256, ZIP, manifest, and package
// preflight verification.
func OpenVerifiedCatalogImportArchive(
	pkg *VerifiedCatalogImportPackage,
) (*VerifiedCatalogImportArchive, error) {
	if pkg == nil ||
		pkg.File == nil ||
		pkg.SizeBytes <= 0 {
		return nil,
			fmt.Errorf(
				"%w: verified package is missing",
				ErrAdminCatalogImportArchiveInvalid,
			)
	}

	if !pkg.Preflight.Valid ||
		!pkg.Preflight.Manifest.Valid {
		return nil,
			fmt.Errorf(
				"%w: package preflight is not valid",
				ErrAdminCatalogImportArchiveInvalid,
			)
	}

	archive, err := zip.NewReader(
		pkg.File,
		pkg.SizeBytes,
	)
	if err != nil {
		return nil,
			fmt.Errorf(
				"%w: reopen ZIP: %v",
				ErrAdminCatalogImportArchiveInvalid,
				err,
			)
	}

	entries := make(
		map[string]*zip.File,
		len(archive.File),
	)

	caseInsensitiveNames := make(
		map[string]string,
		len(archive.File),
	)

	for _, file := range archive.File {
		normalized, safe :=
			normalizeArchiveEntryName(
				file.Name,
			)
		if !safe {
			return nil,
				fmt.Errorf(
					"%w: unsafe ZIP entry %q",
					ErrAdminCatalogImportArchiveInvalid,
					file.Name,
				)
		}

		if file.FileInfo().IsDir() {
			continue
		}

		lowerName := strings.ToLower(
			normalized,
		)

		if previous, exists :=
			caseInsensitiveNames[lowerName]; exists {
			return nil,
				fmt.Errorf(
					"%w: duplicate ZIP entries %q and %q",
					ErrAdminCatalogImportArchiveInvalid,
					previous,
					normalized,
				)
		}

		caseInsensitiveNames[lowerName] =
			normalized

		entries[normalized] = file
	}

	manifest :=
		pkg.Preflight.Manifest.Manifest

	if len(manifest.Releases) == 0 {
		return nil,
			fmt.Errorf(
				"%w: manifest contains no releases",
				ErrAdminCatalogImportArchiveInvalid,
			)
	}

	releases := make(
		map[string]models.CatalogManifestRelease,
		len(manifest.Releases),
	)

	for _, release := range manifest.Releases {
		releaseKey :=
			strings.TrimSpace(
				release.ReleaseKey,
			)

		if releaseKey == "" {
			return nil,
				fmt.Errorf(
					"%w: manifest contains empty release key",
					ErrAdminCatalogImportArchiveInvalid,
				)
		}

		if _, exists := releases[releaseKey]; exists {
			return nil,
				fmt.Errorf(
					"%w: duplicate release key %q",
					ErrAdminCatalogImportArchiveInvalid,
					releaseKey,
				)
		}

		if _, exists :=
			entries[release.ArtworkFilename]; !exists {
			return nil,
				fmt.Errorf(
					"%w: artwork %q for release %q is missing",
					ErrAdminCatalogImportArchiveInvalid,
					release.ArtworkFilename,
					releaseKey,
				)
		}

		for _, track := range release.Tracks {
			if _, exists :=
				entries[track.AudioFilename]; !exists {
				return nil,
					fmt.Errorf(
						"%w: audio %q for release %q track %d is missing",
						ErrAdminCatalogImportArchiveInvalid,
						track.AudioFilename,
						releaseKey,
						track.TrackNumber,
					)
			}
		}

		releases[releaseKey] = release
	}

	return &VerifiedCatalogImportArchive{
		manifest: manifest,
		entries:  entries,
		releases: releases,
	}, nil
}

// Manifest returns a copy of the normalized manifest produced by the
// professional catalog preflight.
func (a *VerifiedCatalogImportArchive) Manifest() models.CatalogManifest {
	if a == nil {
		return models.CatalogManifest{}
	}

	return a.manifest
}

// Release returns the normalized manifest release identified by release_key.
func (a *VerifiedCatalogImportArchive) Release(
	releaseKey string,
) (models.CatalogManifestRelease, error) {
	if a == nil {
		return models.CatalogManifestRelease{},
			ErrAdminCatalogImportArchiveInvalid
	}

	releaseKey =
		strings.TrimSpace(
			releaseKey,
		)

	release, exists :=
		a.releases[releaseKey]
	if !exists {
		return models.CatalogManifestRelease{},
			fmt.Errorf(
				"%w: %q",
				ErrAdminCatalogImportReleaseNotFound,
				releaseKey,
			)
	}

	return release, nil
}

// OpenArtwork opens the artwork referenced by one normalized manifest release.
//
// The caller owns the returned stream and must close it.
func (a *VerifiedCatalogImportArchive) OpenArtwork(
	releaseKey string,
) (io.ReadCloser, error) {
	release, err :=
		a.Release(
			releaseKey,
		)
	if err != nil {
		return nil, err
	}

	return a.openEntry(
		release.ArtworkFilename,
	)
}

// OpenTrackAudio opens the master referenced by a specific track number.
//
// The caller owns the returned stream and must close it.
func (a *VerifiedCatalogImportArchive) OpenTrackAudio(
	releaseKey string,
	trackNumber int,
) (io.ReadCloser, error) {
	release, err :=
		a.Release(
			releaseKey,
		)
	if err != nil {
		return nil, err
	}

	for _, track := range release.Tracks {
		if track.TrackNumber ==
			trackNumber {
			return a.openEntry(
				track.AudioFilename,
			)
		}
	}

	return nil,
		fmt.Errorf(
			"%w: release %q track %d",
			ErrAdminCatalogImportArchiveEntryNotFound,
			releaseKey,
			trackNumber,
		)
}

// OpenEntry opens one exact normalized package path.
//
// This method deliberately does not perform fuzzy, basename, or
// case-insensitive lookup. Manifest references must resolve to the exact
// package entry that passed preflight.
func (a *VerifiedCatalogImportArchive) OpenEntry(
	entryPath string,
) (io.ReadCloser, error) {
	return a.openEntry(
		entryPath,
	)
}

// CatalogImportArchiveEntry is one exact verified ZIP entry opened for
// streaming execution.
type CatalogImportArchiveEntry struct {
	Path      string
	SizeBytes int64
	Reader    io.ReadCloser
}

// OpenMediaEntry opens one exact normalized media path together with the
// uncompressed size recorded in the verified ZIP directory.
//
// The caller owns Reader and must close it.
func (a *VerifiedCatalogImportArchive) OpenMediaEntry(
	entryPath string,
) (CatalogImportArchiveEntry, error) {
	if a == nil {
		return CatalogImportArchiveEntry{},
			ErrAdminCatalogImportArchiveInvalid
	}

	normalized, safe :=
		normalizeArchiveEntryName(
			entryPath,
		)
	if !safe ||
		normalized != entryPath {
		return CatalogImportArchiveEntry{},
			fmt.Errorf(
				"%w: invalid media entry path %q",
				ErrAdminCatalogImportArchiveInvalid,
				entryPath,
			)
	}

	file, exists := a.entries[normalized]
	if !exists {
		return CatalogImportArchiveEntry{},
			fmt.Errorf(
				"%w: %q",
				ErrAdminCatalogImportArchiveEntryNotFound,
				normalized,
			)
	}

	reader, err := file.Open()
	if err != nil {
		return CatalogImportArchiveEntry{},
			fmt.Errorf(
				"open catalog archive entry %q: %w",
				normalized,
				err,
			)
	}

	return CatalogImportArchiveEntry{
		Path: normalized,
		SizeBytes: int64(
			file.UncompressedSize64,
		),
		Reader: reader,
	}, nil
}

func (a *VerifiedCatalogImportArchive) openEntry(
	entryPath string,
) (io.ReadCloser, error) {
	if a == nil {
		return nil,
			ErrAdminCatalogImportArchiveInvalid
	}

	normalized, safe :=
		normalizeArchiveEntryName(
			entryPath,
		)
	if !safe {
		return nil,
			fmt.Errorf(
				"%w: unsafe entry path %q",
				ErrAdminCatalogImportArchiveInvalid,
				entryPath,
			)
	}

	// Require the caller's path to already be canonical. This prevents the
	// execution layer from silently accepting alternate spellings that were
	// not the exact manifest/package reference validated during preflight.
	if normalized != entryPath {
		return nil,
			fmt.Errorf(
				"%w: entry path %q is not canonical",
				ErrAdminCatalogImportArchiveInvalid,
				entryPath,
			)
	}

	file, exists :=
		a.entries[normalized]
	if !exists {
		return nil,
			fmt.Errorf(
				"%w: %q",
				ErrAdminCatalogImportArchiveEntryNotFound,
				normalized,
			)
	}

	reader, err := file.Open()
	if err != nil {
		return nil,
			fmt.Errorf(
				"open catalog archive entry %q: %w",
				normalized,
				err,
			)
	}

	return reader, nil
}
