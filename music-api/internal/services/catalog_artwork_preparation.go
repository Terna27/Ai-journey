package services

import (
	"fmt"
	"io"
	"os"
)

// PreparedCatalogArtwork is a validated, seekable artwork file prepared from
// a streaming ingestion source.
//
// The caller owns File and must call Close.
type PreparedCatalogArtwork struct {
	File *os.File
}

// PrepareCatalogArtwork validates artwork received from a non-seekable
// ingestion source without buffering the complete image in memory.
//
// The source size must already be known from the trusted ingestion boundary.
// The artwork is copied into a private temporary file, validated using the
// shared catalog artwork rules, and rewound for the media provider.
func PrepareCatalogArtwork(
	filename string,
	sizeBytes int64,
	source io.Reader,
) (*PreparedCatalogArtwork, error) {
	if source == nil {
		return nil, fmt.Errorf(
			"%w: artwork reader is required",
			ErrCatalogMediaInvalid,
		)
	}

	if sizeBytes <= 0 {
		return nil, fmt.Errorf(
			"%w: artwork file is empty",
			ErrCatalogMediaInvalid,
		)
	}

	if sizeBytes > CatalogArtworkMaxBytes {
		return nil, fmt.Errorf(
			"%w: artwork must not exceed 10 MB",
			ErrCatalogMediaInvalid,
		)
	}

	file, err := os.CreateTemp(
		"",
		"music-catalog-artwork-*",
	)
	if err != nil {
		return nil, fmt.Errorf(
			"create catalog artwork temporary file: %w",
			err,
		)
	}

	cleanup := func() {
		name := file.Name()
		_ = file.Close()
		_ = os.Remove(name)
	}

	if err := file.Chmod(0o600); err != nil {
		cleanup()

		return nil, fmt.Errorf(
			"secure catalog artwork temporary file: %w",
			err,
		)
	}

	written, err := io.CopyN(
		file,
		source,
		sizeBytes,
	)
	if err != nil {
		cleanup()

		return nil, fmt.Errorf(
			"copy catalog artwork: %w",
			err,
		)
	}

	if written != sizeBytes {
		cleanup()

		return nil, fmt.Errorf(
			"%w: artwork size mismatch",
			ErrCatalogMediaInvalid,
		)
	}

	if err := ValidateCatalogArtwork(
		CatalogMediaValidationInput{
			Filename:  filename,
			SizeBytes: written,
			Reader:    file,
		},
	); err != nil {
		cleanup()
		return nil, err
	}

	return &PreparedCatalogArtwork{
		File: file,
	}, nil
}

// Close closes and removes the private temporary artwork file.
func (p *PreparedCatalogArtwork) Close() error {
	if p == nil ||
		p.File == nil {
		return nil
	}

	name := p.File.Name()

	closeErr := p.File.Close()
	removeErr := os.Remove(name)

	p.File = nil

	if closeErr != nil {
		return fmt.Errorf(
			"close catalog artwork temporary file: %w",
			closeErr,
		)
	}

	if removeErr != nil &&
		!os.IsNotExist(removeErr) {
		return fmt.Errorf(
			"remove catalog artwork temporary file: %w",
			removeErr,
		)
	}

	return nil
}
