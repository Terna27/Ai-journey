package services

import (
	"bytes"
	"context"
	"errors"
	"io"
	"strings"
	"testing"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/smithy-go"
)

type fakeS3PrivateObjectClient struct {
	putCalled bool
	putInput  *s3.PutObjectInput
	putResult *s3.PutObjectOutput
	putErr    error

	getCalled bool
	getInput  *s3.GetObjectInput
	getResult *s3.GetObjectOutput
	getErr    error

	deleteCalled bool
	deleteInput  *s3.DeleteObjectInput
	deleteResult *s3.DeleteObjectOutput
	deleteErr    error
}

func (
	f *fakeS3PrivateObjectClient,
) PutObject(
	_ context.Context,
	input *s3.PutObjectInput,
	_ ...func(*s3.Options),
) (*s3.PutObjectOutput, error) {
	f.putCalled = true
	f.putInput = input

	if f.putResult == nil {
		f.putResult = &s3.PutObjectOutput{}
	}

	return f.putResult, f.putErr
}

func (
	f *fakeS3PrivateObjectClient,
) GetObject(
	_ context.Context,
	input *s3.GetObjectInput,
	_ ...func(*s3.Options),
) (*s3.GetObjectOutput, error) {
	f.getCalled = true
	f.getInput = input

	return f.getResult, f.getErr
}

func (
	f *fakeS3PrivateObjectClient,
) DeleteObject(
	_ context.Context,
	input *s3.DeleteObjectInput,
	_ ...func(*s3.Options),
) (*s3.DeleteObjectOutput, error) {
	f.deleteCalled = true
	f.deleteInput = input

	if f.deleteResult == nil {
		f.deleteResult = &s3.DeleteObjectOutput{}
	}

	return f.deleteResult, f.deleteErr
}

func newTestS3PrivateObjectStorage(
	client s3PrivateObjectClient,
) *S3PrivateObjectStorage {
	return &S3PrivateObjectStorage{
		client: client,
		bucket: "private-catalog",
	}
}

func TestS3PrivateObjectStorageConfigConfigured(
	t *testing.T,
) {
	valid := S3PrivateObjectStorageConfig{
		Endpoint:        "https://example.invalid",
		Region:          "auto",
		Bucket:          "catalog",
		AccessKeyID:     "access-key",
		SecretAccessKey: "secret-key",
	}

	if !valid.Configured() {
		t.Fatal(
			"expected complete configuration to be configured",
		)
	}

	missingSecret := valid
	missingSecret.SecretAccessKey = ""

	if missingSecret.Configured() {
		t.Fatal(
			"expected incomplete configuration to be unconfigured",
		)
	}
}

func TestS3PrivateObjectStoragePut(
	t *testing.T,
) {
	client := &fakeS3PrivateObjectClient{}

	storage :=
		newTestS3PrivateObjectStorage(
			client,
		)

	payload := []byte(
		"private catalog package",
	)

	result, err :=
		storage.PutPrivateObject(
			context.Background(),
			PrivateObjectPutInput{
				ObjectKey: "catalog-imports/41/hash.zip",

				ContentType: "application/zip",

				SizeBytes: int64(
					len(payload),
				),

				Body: bytes.NewReader(
					payload,
				),
			},
		)
	if err != nil {
		t.Fatalf(
			"PutPrivateObject returned error: %v",
			err,
		)
	}

	if !client.putCalled {
		t.Fatal(
			"expected PutObject to be called",
		)
	}

	if client.putInput == nil {
		t.Fatal(
			"expected PutObject input",
		)
	}

	if aws.ToString(
		client.putInput.Bucket,
	) != "private-catalog" {
		t.Fatalf(
			"unexpected bucket: %q",
			aws.ToString(
				client.putInput.Bucket,
			),
		)
	}

	if aws.ToString(
		client.putInput.Key,
	) != "catalog-imports/41/hash.zip" {
		t.Fatalf(
			"unexpected key: %q",
			aws.ToString(
				client.putInput.Key,
			),
		)
	}

	if aws.ToString(
		client.putInput.ContentType,
	) != "application/zip" {
		t.Fatalf(
			"unexpected content type: %q",
			aws.ToString(
				client.putInput.ContentType,
			),
		)
	}

	if aws.ToInt64(
		client.putInput.ContentLength,
	) != int64(
		len(payload),
	) {
		t.Fatalf(
			"unexpected content length: %d",
			aws.ToInt64(
				client.putInput.ContentLength,
			),
		)
	}

	uploaded, err :=
		io.ReadAll(
			client.putInput.Body,
		)
	if err != nil {
		t.Fatalf(
			"read uploaded body: %v",
			err,
		)
	}

	if !bytes.Equal(
		uploaded,
		payload,
	) {
		t.Fatal(
			"uploaded payload differs from source",
		)
	}

	if result.ObjectKey !=
		"catalog-imports/41/hash.zip" {
		t.Fatalf(
			"unexpected result key: %q",
			result.ObjectKey,
		)
	}

	if result.SizeBytes != int64(
		len(payload),
	) {
		t.Fatalf(
			"unexpected result size: %d",
			result.SizeBytes,
		)
	}
}

func TestS3PrivateObjectStoragePutProviderFailure(
	t *testing.T,
) {
	providerErr :=
		errors.New(
			"provider unavailable",
		)

	client := &fakeS3PrivateObjectClient{
		putErr: providerErr,
	}

	storage :=
		newTestS3PrivateObjectStorage(
			client,
		)

	_, err :=
		storage.PutPrivateObject(
			context.Background(),
			PrivateObjectPutInput{
				ObjectKey: "catalog-imports/42/hash.zip",

				SizeBytes: 3,

				Body: strings.NewReader(
					"zip",
				),
			},
		)

	if !errors.Is(
		err,
		providerErr,
	) {
		t.Fatalf(
			"expected provider error to be preserved, got %v",
			err,
		)
	}
}

func TestS3PrivateObjectStorageOpen(
	t *testing.T,
) {
	payload := []byte(
		"stored package",
	)

	client := &fakeS3PrivateObjectClient{
		getResult: &s3.GetObjectOutput{
			Body: io.NopCloser(
				bytes.NewReader(
					payload,
				),
			),

			ContentLength: aws.Int64(
				int64(
					len(payload),
				),
			),
		},
	}

	storage :=
		newTestS3PrivateObjectStorage(
			client,
		)

	result, err :=
		storage.OpenPrivateObject(
			context.Background(),
			"catalog-imports/43/hash.zip",
		)
	if err != nil {
		t.Fatalf(
			"OpenPrivateObject returned error: %v",
			err,
		)
	}
	defer result.Body.Close()

	if !client.getCalled {
		t.Fatal(
			"expected GetObject to be called",
		)
	}

	if aws.ToString(
		client.getInput.Bucket,
	) != "private-catalog" {
		t.Fatalf(
			"unexpected bucket: %q",
			aws.ToString(
				client.getInput.Bucket,
			),
		)
	}

	if aws.ToString(
		client.getInput.Key,
	) != "catalog-imports/43/hash.zip" {
		t.Fatalf(
			"unexpected key: %q",
			aws.ToString(
				client.getInput.Key,
			),
		)
	}

	if result.ObjectKey !=
		"catalog-imports/43/hash.zip" {
		t.Fatalf(
			"unexpected result key: %q",
			result.ObjectKey,
		)
	}

	if result.SizeBytes != int64(
		len(payload),
	) {
		t.Fatalf(
			"unexpected result size: %d",
			result.SizeBytes,
		)
	}

	body, err :=
		io.ReadAll(
			result.Body,
		)
	if err != nil {
		t.Fatalf(
			"read returned body: %v",
			err,
		)
	}

	if !bytes.Equal(
		body,
		payload,
	) {
		t.Fatal(
			"downloaded payload differs from source",
		)
	}
}

func TestS3PrivateObjectStorageOpenNotFound(
	t *testing.T,
) {
	client := &fakeS3PrivateObjectClient{
		getErr: &smithy.GenericAPIError{
			Code: "NoSuchKey",

			Message: "missing",
		},
	}

	storage :=
		newTestS3PrivateObjectStorage(
			client,
		)

	_, err :=
		storage.OpenPrivateObject(
			context.Background(),
			"catalog-imports/404/hash.zip",
		)

	if !errors.Is(
		err,
		ErrPrivateObjectNotFound,
	) {
		t.Fatalf(
			"expected ErrPrivateObjectNotFound, got %v",
			err,
		)
	}
}

func TestS3PrivateObjectStorageOpenRejectsInvalidProviderResponse(
	t *testing.T,
) {
	client := &fakeS3PrivateObjectClient{
		getResult: &s3.GetObjectOutput{
			Body: io.NopCloser(
				strings.NewReader(
					"zip",
				),
			),

			ContentLength: aws.Int64(
				0,
			),
		},
	}

	storage :=
		newTestS3PrivateObjectStorage(
			client,
		)

	_, err :=
		storage.OpenPrivateObject(
			context.Background(),
			"catalog-imports/45/hash.zip",
		)

	if err == nil {
		t.Fatal(
			"expected invalid provider response to fail",
		)
	}
}

func TestS3PrivateObjectStorageDelete(
	t *testing.T,
) {
	client := &fakeS3PrivateObjectClient{}

	storage :=
		newTestS3PrivateObjectStorage(
			client,
		)

	err :=
		storage.DeletePrivateObject(
			context.Background(),
			"catalog-imports/46/hash.zip",
		)
	if err != nil {
		t.Fatalf(
			"DeletePrivateObject returned error: %v",
			err,
		)
	}

	if !client.deleteCalled {
		t.Fatal(
			"expected DeleteObject to be called",
		)
	}

	if aws.ToString(
		client.deleteInput.Bucket,
	) != "private-catalog" {
		t.Fatalf(
			"unexpected bucket: %q",
			aws.ToString(
				client.deleteInput.Bucket,
			),
		)
	}

	if aws.ToString(
		client.deleteInput.Key,
	) != "catalog-imports/46/hash.zip" {
		t.Fatalf(
			"unexpected key: %q",
			aws.ToString(
				client.deleteInput.Key,
			),
		)
	}
}

func TestS3PrivateObjectStorageUnavailable(
	t *testing.T,
) {
	var storage *S3PrivateObjectStorage

	_, err :=
		storage.PutPrivateObject(
			context.Background(),
			PrivateObjectPutInput{},
		)

	if !errors.Is(
		err,
		ErrPrivateObjectStorageUnavailable,
	) {
		t.Fatalf(
			"expected storage unavailable, got %v",
			err,
		)
	}

	_, err =
		storage.OpenPrivateObject(
			context.Background(),
			"catalog.zip",
		)

	if !errors.Is(
		err,
		ErrPrivateObjectStorageUnavailable,
	) {
		t.Fatalf(
			"expected storage unavailable, got %v",
			err,
		)
	}

	err =
		storage.DeletePrivateObject(
			context.Background(),
			"catalog.zip",
		)

	if !errors.Is(
		err,
		ErrPrivateObjectStorageUnavailable,
	) {
		t.Fatalf(
			"expected storage unavailable, got %v",
			err,
		)
	}
}
