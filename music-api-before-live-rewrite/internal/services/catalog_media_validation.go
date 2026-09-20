package services

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"path/filepath"
	"strings"
)

const (
	CatalogArtworkMaxBytes     int64 = 10 << 20
	CatalogArtworkMinDimension       = 1000
	CatalogArtworkMaxDimension       = 6000

	CatalogAudioMaxBytes int64 = 250 << 20
)

var (
	ErrCatalogMediaInvalid = errors.New(
		"catalog media is invalid",
	)
)

type CatalogMediaValidationInput struct {
	Filename  string
	SizeBytes int64
	Reader    io.ReadSeeker
}

// CatalogValidatedMedia is a validated streaming media object.
//
// Reader contains the complete original media stream, including the bytes
// consumed during validation. The caller must continue reading Reader rather
// than the original source after validation.
type CatalogValidatedMedia struct {
	Reader io.Reader
}

// ValidateCatalogAudioStream validates an audio master without requiring a
// seekable source or buffering the complete master in memory.
//
// It reads at most the first 512 bytes for signature validation and returns a
// reconstructed stream containing those bytes followed by the unread source.
func ValidateCatalogAudioStream(
	filename string,
	sizeBytes int64,
	reader io.Reader,
) (CatalogValidatedMedia, error) {
	if reader == nil {
		return CatalogValidatedMedia{},
			catalogMediaValidationError(
				"audio reader is required",
			)
	}

	if sizeBytes <= 0 {
		return CatalogValidatedMedia{},
			catalogMediaValidationError(
				"audio file is empty",
			)
	}

	if sizeBytes > CatalogAudioMaxBytes {
		return CatalogValidatedMedia{},
			catalogMediaValidationError(
				"audio must not exceed 250 MB",
			)
	}

	extension := strings.ToLower(
		filepath.Ext(
			strings.TrimSpace(filename),
		),
	)

	switch extension {
	case ".mp3", ".wav", ".flac":
	default:
		return CatalogValidatedMedia{},
			catalogMediaValidationError(
				"audio must be an MP3, WAV, or FLAC file",
			)
	}

	header := make([]byte, 512)

	n, err := io.ReadFull(
		reader,
		header,
	)
	if err != nil &&
		!errors.Is(err, io.EOF) &&
		!errors.Is(err, io.ErrUnexpectedEOF) {
		return CatalogValidatedMedia{},
			catalogMediaValidationError(
				"could not inspect audio file",
			)
	}

	header = header[:n]

	if len(header) == 0 {
		return CatalogValidatedMedia{},
			catalogMediaValidationError(
				"audio file is empty",
			)
	}

	contentType := http.DetectContentType(
		header,
	)

	if !catalogAudioContentMatches(
		extension,
		contentType,
		header,
	) {
		return CatalogValidatedMedia{},
			catalogMediaValidationError(
				"audio content does not match the uploaded file type",
			)
	}

	return CatalogValidatedMedia{
		Reader: io.MultiReader(
			bytes.NewReader(header),
			reader,
		),
	}, nil
}

// ValidateCatalogArtwork validates release artwork independently of the
// transport that supplied it. It is therefore safe to use for both HTTP
// multipart uploads and files opened from a verified bulk catalog package.
//
// On success the reader is rewound to byte zero and is ready for upload.
func ValidateCatalogArtwork(
	input CatalogMediaValidationInput,
) error {
	if input.Reader == nil {
		return catalogMediaValidationError(
			"artwork reader is required",
		)
	}

	if input.SizeBytes <= 0 {
		return catalogMediaValidationError(
			"artwork file is empty",
		)
	}

	if input.SizeBytes > CatalogArtworkMaxBytes {
		return catalogMediaValidationError(
			"artwork must not exceed 10 MB",
		)
	}

	extension := strings.ToLower(
		filepath.Ext(
			strings.TrimSpace(input.Filename),
		),
	)

	switch extension {
	case ".jpg", ".jpeg", ".png":
	default:
		return catalogMediaValidationError(
			"artwork must be a JPEG or PNG image",
		)
	}

	header, err := readCatalogMediaHeader(
		input.Reader,
	)
	if err != nil {
		return catalogMediaValidationError(
			"could not inspect artwork",
		)
	}

	contentType := http.DetectContentType(header)

	switch contentType {
	case "image/jpeg":
		if extension != ".jpg" &&
			extension != ".jpeg" {
			return catalogMediaValidationError(
				"artwork content does not match the file extension",
			)
		}

	case "image/png":
		if extension != ".png" {
			return catalogMediaValidationError(
				"artwork content does not match the file extension",
			)
		}

	default:
		return catalogMediaValidationError(
			"artwork must be a JPEG or PNG image",
		)
	}

	if err := rewindCatalogMedia(
		input.Reader,
		"artwork",
	); err != nil {
		return err
	}

	config, format, err := image.DecodeConfig(
		input.Reader,
	)
	if err != nil {
		_ = rewindCatalogMedia(
			input.Reader,
			"artwork",
		)

		return catalogMediaValidationError(
			"artwork is not a valid JPEG or PNG image",
		)
	}

	switch extension {
	case ".jpg", ".jpeg":
		if format != "jpeg" {
			_ = rewindCatalogMedia(
				input.Reader,
				"artwork",
			)

			return catalogMediaValidationError(
				"artwork content does not match the file extension",
			)
		}

	case ".png":
		if format != "png" {
			_ = rewindCatalogMedia(
				input.Reader,
				"artwork",
			)

			return catalogMediaValidationError(
				"artwork content does not match the file extension",
			)
		}
	}

	if config.Width < CatalogArtworkMinDimension ||
		config.Height < CatalogArtworkMinDimension {
		_ = rewindCatalogMedia(
			input.Reader,
			"artwork",
		)

		return catalogMediaValidationError(
			"artwork width and height must each be at least 1000 pixels",
		)
	}

	if config.Width > CatalogArtworkMaxDimension ||
		config.Height > CatalogArtworkMaxDimension {
		_ = rewindCatalogMedia(
			input.Reader,
			"artwork",
		)

		return catalogMediaValidationError(
			"artwork width and height must not exceed 6000 pixels",
		)
	}

	return rewindCatalogMedia(
		input.Reader,
		"artwork",
	)
}

// ValidateCatalogAudio validates a catalog audio master independently of its
// transport. This intentionally performs inexpensive ingestion-boundary
// validation only. Deep codec probing/transcoding belongs in the later media
// processing pipeline.
//
// On success the reader is rewound to byte zero and is ready for upload.
func ValidateCatalogAudio(
	input CatalogMediaValidationInput,
) error {
	if input.Reader == nil {
		return catalogMediaValidationError(
			"audio reader is required",
		)
	}

	if input.SizeBytes <= 0 {
		return catalogMediaValidationError(
			"audio file is empty",
		)
	}

	if input.SizeBytes > CatalogAudioMaxBytes {
		return catalogMediaValidationError(
			"audio must not exceed 250 MB",
		)
	}

	extension := strings.ToLower(
		filepath.Ext(
			strings.TrimSpace(input.Filename),
		),
	)

	switch extension {
	case ".mp3", ".wav", ".flac":
	default:
		return catalogMediaValidationError(
			"audio must be an MP3, WAV, or FLAC file",
		)
	}

	header, err := readCatalogMediaHeader(
		input.Reader,
	)
	if err != nil {
		return catalogMediaValidationError(
			"could not inspect audio file",
		)
	}

	if len(header) == 0 {
		return catalogMediaValidationError(
			"audio file is empty",
		)
	}

	contentType := http.DetectContentType(
		header,
	)

	if !catalogAudioContentMatches(
		extension,
		contentType,
		header,
	) {
		return catalogMediaValidationError(
			"audio content does not match the uploaded file type",
		)
	}

	return rewindCatalogMedia(
		input.Reader,
		"audio",
	)
}

func catalogAudioContentMatches(
	extension string,
	contentType string,
	header []byte,
) bool {
	switch extension {
	case ".mp3":
		return contentType == "audio/mpeg" ||
			hasID3Signature(header) ||
			hasMPEGFrameSync(header)

	case ".wav":
		return hasWAVSignature(header)

	case ".flac":
		return hasFLACSignature(header)

	default:
		return false
	}
}

func hasWAVSignature(
	header []byte,
) bool {
	return len(header) >= 12 &&
		string(header[0:4]) == "RIFF" &&
		string(header[8:12]) == "WAVE"
}

func hasFLACSignature(
	header []byte,
) bool {
	return len(header) >= 4 &&
		string(header[0:4]) == "fLaC"
}

func hasID3Signature(
	header []byte,
) bool {
	return len(header) >= 3 &&
		string(header[0:3]) == "ID3"
}

func hasMPEGFrameSync(
	header []byte,
) bool {
	if len(header) < 2 {
		return false
	}

	return header[0] == 0xff &&
		(header[1]&0xe0) == 0xe0
}

func readCatalogMediaHeader(
	reader io.ReadSeeker,
) ([]byte, error) {
	if _, err := reader.Seek(
		0,
		io.SeekStart,
	); err != nil {
		return nil, err
	}

	buffer := make(
		[]byte,
		512,
	)

	n, err := reader.Read(buffer)
	if err != nil &&
		!errors.Is(err, io.EOF) {
		return nil, err
	}

	return buffer[:n], nil
}

func rewindCatalogMedia(
	reader io.ReadSeeker,
	kind string,
) error {
	if _, err := reader.Seek(
		0,
		io.SeekStart,
	); err != nil {
		return catalogMediaValidationError(
			fmt.Sprintf(
				"could not prepare %s for upload",
				kind,
			),
		)
	}

	return nil
}

func catalogMediaValidationError(
	message string,
) error {
	return fmt.Errorf(
		"%w: %s",
		ErrCatalogMediaInvalid,
		message,
	)
}
