package services

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/smithy-go"
)

type S3PrivateObjectStorageConfig struct {
	Endpoint string

	Region string

	Bucket string

	AccessKeyID string

	SecretAccessKey string

	UsePathStyle bool
}

func (
	c S3PrivateObjectStorageConfig,
) Configured() bool {
	return strings.TrimSpace(c.Endpoint) != "" &&
		strings.TrimSpace(c.Region) != "" &&
		strings.TrimSpace(c.Bucket) != "" &&
		strings.TrimSpace(c.AccessKeyID) != "" &&
		strings.TrimSpace(c.SecretAccessKey) != ""
}

func (
	c S3PrivateObjectStorageConfig,
) validate() error {
	if strings.TrimSpace(c.Endpoint) == "" {
		return errors.New(
			"private object storage endpoint is required",
		)
	}

	if strings.TrimSpace(c.Region) == "" {
		return errors.New(
			"private object storage region is required",
		)
	}

	if strings.TrimSpace(c.Bucket) == "" {
		return errors.New(
			"private object storage bucket is required",
		)
	}

	if strings.TrimSpace(c.AccessKeyID) == "" {
		return errors.New(
			"private object storage access key ID is required",
		)
	}

	if strings.TrimSpace(c.SecretAccessKey) == "" {
		return errors.New(
			"private object storage secret access key is required",
		)
	}

	return nil
}

type s3PrivateObjectClient interface {
	PutObject(
		ctx context.Context,
		params *s3.PutObjectInput,
		optFns ...func(*s3.Options),
	) (*s3.PutObjectOutput, error)

	GetObject(
		ctx context.Context,
		params *s3.GetObjectInput,
		optFns ...func(*s3.Options),
	) (*s3.GetObjectOutput, error)

	DeleteObject(
		ctx context.Context,
		params *s3.DeleteObjectInput,
		optFns ...func(*s3.Options),
	) (*s3.DeleteObjectOutput, error)
}

// S3PrivateObjectStorage stores unreleased catalog packages in a private
// S3-compatible bucket.
//
// It deliberately exposes only internal object keys through the application's
// PrivateObjectStorage interface. No public URLs or ACLs are generated.
type S3PrivateObjectStorage struct {
	client s3PrivateObjectClient

	bucket string
}

func NewS3PrivateObjectStorage(
	ctx context.Context,
	cfg S3PrivateObjectStorageConfig,
) (*S3PrivateObjectStorage, error) {
	if err := cfg.validate(); err != nil {
		return nil, err
	}

	region := strings.TrimSpace(
		cfg.Region,
	)

	accessKeyID := strings.TrimSpace(
		cfg.AccessKeyID,
	)

	secretAccessKey := strings.TrimSpace(
		cfg.SecretAccessKey,
	)

	awsCfg, err :=
		awsconfig.LoadDefaultConfig(
			ctx,
			awsconfig.WithRegion(
				region,
			),
			awsconfig.WithCredentialsProvider(
				credentials.NewStaticCredentialsProvider(
					accessKeyID,
					secretAccessKey,
					"",
				),
			),
		)
	if err != nil {
		return nil,
			fmt.Errorf(
				"load private object storage configuration: %w",
				err,
			)
	}

	endpoint := strings.TrimSpace(
		cfg.Endpoint,
	)

	client :=
		s3.NewFromConfig(
			awsCfg,
			func(options *s3.Options) {
				options.BaseEndpoint =
					aws.String(
						endpoint,
					)

				options.UsePathStyle =
					cfg.UsePathStyle
			},
		)

	return &S3PrivateObjectStorage{
			client: client,

			bucket: strings.TrimSpace(
				cfg.Bucket,
			),
		},
		nil
}

func (
	s *S3PrivateObjectStorage,
) PutPrivateObject(
	ctx context.Context,
	input PrivateObjectPutInput,
) (PrivateObject, error) {
	if s == nil ||
		s.client == nil ||
		strings.TrimSpace(s.bucket) == "" {
		return PrivateObject{},
			ErrPrivateObjectStorageUnavailable
	}

	if err := validatePrivateObjectPutInput(
		input,
	); err != nil {
		return PrivateObject{}, err
	}

	objectKey := strings.TrimSpace(
		input.ObjectKey,
	)

	contentType := strings.TrimSpace(
		input.ContentType,
	)

	putInput := &s3.PutObjectInput{
		Bucket: aws.String(
			s.bucket,
		),

		Key: aws.String(
			objectKey,
		),

		Body: input.Body,

		ContentLength: aws.Int64(
			input.SizeBytes,
		),
	}

	if contentType != "" {
		putInput.ContentType =
			aws.String(
				contentType,
			)
	}

	_, err :=
		s.client.PutObject(
			ctx,
			putInput,
		)
	if err != nil {
		return PrivateObject{},
			fmt.Errorf(
				"put private object %q: %w",
				objectKey,
				err,
			)
	}

	return PrivateObject{
			ObjectKey: objectKey,

			SizeBytes: input.SizeBytes,
		},
		nil
}

func (
	s *S3PrivateObjectStorage,
) OpenPrivateObject(
	ctx context.Context,
	objectKey string,
) (PrivateObjectReader, error) {
	if s == nil ||
		s.client == nil ||
		strings.TrimSpace(s.bucket) == "" {
		return PrivateObjectReader{},
			ErrPrivateObjectStorageUnavailable
	}

	objectKey = strings.TrimSpace(
		objectKey,
	)

	if objectKey == "" {
		return PrivateObjectReader{},
			errors.New(
				"private object key is required",
			)
	}

	result, err :=
		s.client.GetObject(
			ctx,
			&s3.GetObjectInput{
				Bucket: aws.String(
					s.bucket,
				),

				Key: aws.String(
					objectKey,
				),
			},
		)
	if err != nil {
		if isS3ObjectNotFound(
			err,
		) {
			return PrivateObjectReader{},
				ErrPrivateObjectNotFound
		}

		return PrivateObjectReader{},
			fmt.Errorf(
				"open private object %q: %w",
				objectKey,
				err,
			)
	}

	if result == nil ||
		result.Body == nil {
		return PrivateObjectReader{},
			fmt.Errorf(
				"open private object %q: storage returned an empty body",
				objectKey,
			)
	}

	if result.ContentLength == nil ||
		*result.ContentLength <= 0 {
		_ = result.Body.Close()

		return PrivateObjectReader{},
			fmt.Errorf(
				"open private object %q: storage returned an invalid content length",
				objectKey,
			)
	}

	reader := PrivateObjectReader{
		ObjectKey: objectKey,

		SizeBytes: *result.ContentLength,

		Body: result.Body,
	}

	if err := validatePrivateObjectReader(
		reader,
		objectKey,
	); err != nil {
		_ = result.Body.Close()

		return PrivateObjectReader{},
			err
	}

	return reader, nil
}

func (
	s *S3PrivateObjectStorage,
) DeletePrivateObject(
	ctx context.Context,
	objectKey string,
) error {
	if s == nil ||
		s.client == nil ||
		strings.TrimSpace(s.bucket) == "" {
		return ErrPrivateObjectStorageUnavailable
	}

	objectKey = strings.TrimSpace(
		objectKey,
	)

	if objectKey == "" {
		return errors.New(
			"private object key is required",
		)
	}

	_, err :=
		s.client.DeleteObject(
			ctx,
			&s3.DeleteObjectInput{
				Bucket: aws.String(
					s.bucket,
				),

				Key: aws.String(
					objectKey,
				),
			},
		)
	if err != nil {
		return fmt.Errorf(
			"delete private object %q: %w",
			objectKey,
			err,
		)
	}

	return nil
}

func isS3ObjectNotFound(
	err error,
) bool {
	if err == nil {
		return false
	}

	var apiErr smithy.APIError

	if !errors.As(
		err,
		&apiErr,
	) {
		return false
	}

	switch apiErr.ErrorCode() {
	case "NoSuchKey",
		"NotFound",
		"NoSuchObject":
		return true

	default:
		return false
	}
}

var _ PrivateObjectStorage = (*S3PrivateObjectStorage)(nil)
