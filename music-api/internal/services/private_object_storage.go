package services

import (
	"context"
	"errors"
	"fmt"
	"io"
	"strings"
)

var (
	ErrPrivateObjectStorageUnavailable = errors.New(
		"private object storage is unavailable",
	)

	ErrPrivateObjectNotFound = errors.New(
		"private object not found",
	)
)

// PrivateObjectPutInput describes one object that must be stored privately.
//
// ObjectKey is an internal storage identifier. It is never a public URL.
//
// Body ownership remains with the caller. Implementations must not close it.
type PrivateObjectPutInput struct {
	ObjectKey string

	ContentType string

	SizeBytes int64

	Body io.Reader
}

// PrivateObject describes the metadata returned after a successful private
// object upload.
type PrivateObject struct {
	ObjectKey string

	SizeBytes int64
}

// PrivateObjectReader represents a privately stored object opened for
// streaming.
//
// The caller owns Body and must close it.
type PrivateObjectReader struct {
	ObjectKey string

	SizeBytes int64

	Body io.ReadCloser
}

// PrivateObjectStorage is the provider-neutral boundary used by catalog
// ingestion.
//
// Implementations may use AWS S3, Cloudflare R2, Backblaze B2, MinIO, or
// another private S3-compatible provider without changing catalog business
// logic.
type PrivateObjectStorage interface {
	PutPrivateObject(
		ctx context.Context,
		input PrivateObjectPutInput,
	) (PrivateObject, error)

	OpenPrivateObject(
		ctx context.Context,
		objectKey string,
	) (PrivateObjectReader, error)

	DeletePrivateObject(
		ctx context.Context,
		objectKey string,
	) error
}

func validatePrivateObjectPutInput(
	input PrivateObjectPutInput,
) error {
	if strings.TrimSpace(input.ObjectKey) == "" {
		return errors.New(
			"private object key is required",
		)
	}

	if input.SizeBytes <= 0 {
		return errors.New(
			"private object size must be positive",
		)
	}

	if input.Body == nil {
		return errors.New(
			"private object body is required",
		)
	}

	return nil
}

func validatePrivateObject(
	object PrivateObject,
	expectedObjectKey string,
	expectedSizeBytes int64,
) error {
	object.ObjectKey =
		strings.TrimSpace(
			object.ObjectKey,
		)

	if object.ObjectKey == "" {
		return errors.New(
			"private object storage returned an empty object key",
		)
	}

	if object.ObjectKey !=
		strings.TrimSpace(expectedObjectKey) {
		return fmt.Errorf(
			"private object storage returned unexpected object key %q",
			object.ObjectKey,
		)
	}

	if object.SizeBytes <= 0 {
		return errors.New(
			"private object storage returned an invalid object size",
		)
	}

	if expectedSizeBytes > 0 &&
		object.SizeBytes != expectedSizeBytes {
		return fmt.Errorf(
			"private object size mismatch: expected %d bytes, got %d",
			expectedSizeBytes,
			object.SizeBytes,
		)
	}

	return nil
}

func validatePrivateObjectReader(
	object PrivateObjectReader,
	expectedObjectKey string,
) error {
	object.ObjectKey =
		strings.TrimSpace(
			object.ObjectKey,
		)

	if object.ObjectKey == "" {
		return errors.New(
			"private object storage returned an empty object key",
		)
	}

	if object.ObjectKey !=
		strings.TrimSpace(expectedObjectKey) {
		return fmt.Errorf(
			"private object storage returned unexpected object key %q",
			object.ObjectKey,
		)
	}

	if object.SizeBytes <= 0 {
		return errors.New(
			"private object storage returned an invalid object size",
		)
	}

	if object.Body == nil {
		return errors.New(
			"private object storage returned an empty object body",
		)
	}

	return nil
}
