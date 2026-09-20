package services

import (
	"bytes"
	"errors"
	"image"
	"image/jpeg"
	"image/png"
	"testing"
)

func TestValidateCatalogArtworkJPEG(t *testing.T) {
	data := makeCatalogValidationJPEG(
		t,
		1000,
		1000,
	)

	reader := bytes.NewReader(data)

	err := ValidateCatalogArtwork(
		CatalogMediaValidationInput{
			Filename:  "cover.jpg",
			SizeBytes: int64(len(data)),
			Reader:    reader,
		},
	)
	if err != nil {
		t.Fatalf(
			"ValidateCatalogArtwork() error = %v",
			err,
		)
	}

	position, err := reader.Seek(
		0,
		1,
	)
	if err != nil {
		t.Fatal(err)
	}

	if position != 0 {
		t.Fatalf(
			"reader position = %d, want 0",
			position,
		)
	}
}

func TestValidateCatalogArtworkPNG(t *testing.T) {
	data := makeCatalogValidationPNG(
		t,
		1000,
		1000,
	)

	err := ValidateCatalogArtwork(
		CatalogMediaValidationInput{
			Filename:  "cover.png",
			SizeBytes: int64(len(data)),
			Reader:    bytes.NewReader(data),
		},
	)
	if err != nil {
		t.Fatalf(
			"ValidateCatalogArtwork() error = %v",
			err,
		)
	}
}

func TestValidateCatalogArtworkRejectsTooSmall(t *testing.T) {
	data := makeCatalogValidationJPEG(
		t,
		999,
		1000,
	)

	err := ValidateCatalogArtwork(
		CatalogMediaValidationInput{
			Filename:  "cover.jpg",
			SizeBytes: int64(len(data)),
			Reader:    bytes.NewReader(data),
		},
	)

	if !errors.Is(
		err,
		ErrCatalogMediaInvalid,
	) {
		t.Fatalf(
			"error = %v, want ErrCatalogMediaInvalid",
			err,
		)
	}
}

func TestValidateCatalogArtworkRejectsExtensionMismatch(
	t *testing.T,
) {
	data := makeCatalogValidationPNG(
		t,
		1000,
		1000,
	)

	err := ValidateCatalogArtwork(
		CatalogMediaValidationInput{
			Filename:  "cover.jpg",
			SizeBytes: int64(len(data)),
			Reader:    bytes.NewReader(data),
		},
	)

	if !errors.Is(
		err,
		ErrCatalogMediaInvalid,
	) {
		t.Fatalf(
			"error = %v, want ErrCatalogMediaInvalid",
			err,
		)
	}
}

func TestValidateCatalogArtworkRejectsOversize(t *testing.T) {
	err := ValidateCatalogArtwork(
		CatalogMediaValidationInput{
			Filename: "cover.jpg",

			SizeBytes: CatalogArtworkMaxBytes + 1,

			Reader: bytes.NewReader(
				[]byte("unused"),
			),
		},
	)

	if !errors.Is(
		err,
		ErrCatalogMediaInvalid,
	) {
		t.Fatalf(
			"error = %v, want ErrCatalogMediaInvalid",
			err,
		)
	}
}

func TestValidateCatalogAudioWAV(t *testing.T) {
	data := []byte{
		'R', 'I', 'F', 'F',
		0x24, 0x00, 0x00, 0x00,
		'W', 'A', 'V', 'E',
		'f', 'm', 't', ' ',
	}

	reader := bytes.NewReader(data)

	err := ValidateCatalogAudio(
		CatalogMediaValidationInput{
			Filename:  "master.wav",
			SizeBytes: int64(len(data)),
			Reader:    reader,
		},
	)
	if err != nil {
		t.Fatalf(
			"ValidateCatalogAudio() error = %v",
			err,
		)
	}

	position, err := reader.Seek(
		0,
		1,
	)
	if err != nil {
		t.Fatal(err)
	}

	if position != 0 {
		t.Fatalf(
			"reader position = %d, want 0",
			position,
		)
	}
}

func TestValidateCatalogAudioFLAC(t *testing.T) {
	data := []byte{
		'f', 'L', 'a', 'C',
		0x00, 0x00, 0x00, 0x22,
	}

	err := ValidateCatalogAudio(
		CatalogMediaValidationInput{
			Filename:  "master.flac",
			SizeBytes: int64(len(data)),
			Reader:    bytes.NewReader(data),
		},
	)
	if err != nil {
		t.Fatalf(
			"ValidateCatalogAudio() error = %v",
			err,
		)
	}
}

func TestValidateCatalogAudioMP3ID3(t *testing.T) {
	data := []byte{
		'I', 'D', '3',
		0x04, 0x00, 0x00,
		0x00, 0x00, 0x00, 0x00,
	}

	err := ValidateCatalogAudio(
		CatalogMediaValidationInput{
			Filename:  "master.mp3",
			SizeBytes: int64(len(data)),
			Reader:    bytes.NewReader(data),
		},
	)
	if err != nil {
		t.Fatalf(
			"ValidateCatalogAudio() error = %v",
			err,
		)
	}
}

func TestValidateCatalogAudioRejectsDisguisedWAV(
	t *testing.T,
) {
	err := ValidateCatalogAudio(
		CatalogMediaValidationInput{
			Filename: "master.wav",

			SizeBytes: 18,

			Reader: bytes.NewReader(
				[]byte("not really wav data"),
			),
		},
	)

	if !errors.Is(
		err,
		ErrCatalogMediaInvalid,
	) {
		t.Fatalf(
			"error = %v, want ErrCatalogMediaInvalid",
			err,
		)
	}
}

func TestValidateCatalogAudioRejectsExtensionMismatch(
	t *testing.T,
) {
	data := []byte{
		'f', 'L', 'a', 'C',
		0x00, 0x00, 0x00, 0x22,
	}

	err := ValidateCatalogAudio(
		CatalogMediaValidationInput{
			Filename:  "master.wav",
			SizeBytes: int64(len(data)),
			Reader:    bytes.NewReader(data),
		},
	)

	if !errors.Is(
		err,
		ErrCatalogMediaInvalid,
	) {
		t.Fatalf(
			"error = %v, want ErrCatalogMediaInvalid",
			err,
		)
	}
}

func TestValidateCatalogAudioRejectsOversize(t *testing.T) {
	err := ValidateCatalogAudio(
		CatalogMediaValidationInput{
			Filename: "master.flac",

			SizeBytes: CatalogAudioMaxBytes + 1,

			Reader: bytes.NewReader(
				[]byte("unused"),
			),
		},
	)

	if !errors.Is(
		err,
		ErrCatalogMediaInvalid,
	) {
		t.Fatalf(
			"error = %v, want ErrCatalogMediaInvalid",
			err,
		)
	}
}

func makeCatalogValidationJPEG(
	t *testing.T,
	width int,
	height int,
) []byte {
	t.Helper()

	var buffer bytes.Buffer

	err := jpeg.Encode(
		&buffer,
		image.NewRGBA(
			image.Rect(
				0,
				0,
				width,
				height,
			),
		),
		nil,
	)
	if err != nil {
		t.Fatalf(
			"encode JPEG: %v",
			err,
		)
	}

	return buffer.Bytes()
}

func makeCatalogValidationPNG(
	t *testing.T,
	width int,
	height int,
) []byte {
	t.Helper()

	var buffer bytes.Buffer

	err := png.Encode(
		&buffer,
		image.NewRGBA(
			image.Rect(
				0,
				0,
				width,
				height,
			),
		),
	)
	if err != nil {
		t.Fatalf(
			"encode PNG: %v",
			err,
		)
	}

	return buffer.Bytes()
}
