package services

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/url"
	"path/filepath"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
)

var (
	ErrStorageUnavailable      = errors.New("media storage service is unavailable")
	ErrInvalidObjectKey        = errors.New("invalid or empty object key")
	ErrUnsupportedFileType     = errors.New("unsupported file type")
	ErrIncompleteR2Config      = errors.New("cloudflare R2 configuration is incomplete")
	ErrEmptyUploadReader       = errors.New("upload reader cannot be nil")
	ErrInvalidStoragePublicURL = errors.New("invalid storage public URL")
)

// MediaUploadResult represents the result of a media asset upload to Cloudflare R2.
//
// PublicID holds the R2 object key (e.g. "music/images/track-123456-abc.jpg"), which
// aligns with existing PostgreSQL schema columns (..._public_id).
// URL holds the full public HTTPS delivery URL.
type MediaUploadResult struct {
	URL       string
	PublicID  string
	Key       string
	SizeBytes int64
}

// CloudinaryUploadResult is preserved as a type alias so that existing catalog executor
// boundaries and tests maintain 100% compile-time and runtime compatibility.
type CloudinaryUploadResult = MediaUploadResult

// MediaUploadInput defines the parameter payload for uploading a raw object to R2.
type MediaUploadInput struct {
	File         io.Reader
	Filename     string
	Folder       string
	ContentType  string
	ExpectedType string // "image", "audio", "video", or ""
	SizeBytes    int64  // Optional; -1 if unknown
}

// MediaStorage is the clean abstraction for media storage operations across SalemX.
type MediaStorage interface {
	UploadImage(ctx context.Context, file io.Reader, filename string, folder string) (MediaUploadResult, error)
	UploadAudio(ctx context.Context, file io.Reader, filename string, folder string) (MediaUploadResult, error)
	UploadVideo(ctx context.Context, file io.Reader, filename string, folder string) (MediaUploadResult, error)
	UploadObject(ctx context.Context, input MediaUploadInput) (MediaUploadResult, error)
	DownloadObject(ctx context.Context, objectKey string, destination io.Writer) error
	DeleteAsset(ctx context.Context, publicID string, resourceType string) error
	PublicURL(objectKey string) string
	ObjectExists(ctx context.Context, objectKey string) (bool, error)
	BucketName() string
}

// R2StorageConfig contains the configuration required to initialize the Cloudflare R2 S3 client.
type R2StorageConfig struct {
	AccountID       string
	AccessKeyID     string
	SecretAccessKey string
	BucketName      string
	Endpoint        string
	PublicURL       string
	Region          string
}

// Validate ensures all required Cloudflare R2 settings are provided and well-formed.
func (c R2StorageConfig) Validate() error {
	endpoint := strings.TrimSpace(c.Endpoint)
	accountID := strings.TrimSpace(c.AccountID)
	if endpoint == "" && accountID == "" {
		return fmt.Errorf("%w: endpoint or account ID is required", ErrIncompleteR2Config)
	}

	if strings.TrimSpace(c.AccessKeyID) == "" {
		return fmt.Errorf("%w: access key ID is required", ErrIncompleteR2Config)
	}
	if strings.TrimSpace(c.SecretAccessKey) == "" {
		return fmt.Errorf("%w: secret access key is required", ErrIncompleteR2Config)
	}
	if strings.TrimSpace(c.BucketName) == "" {
		return fmt.Errorf("%w: bucket name is required", ErrIncompleteR2Config)
	}

	publicURL := strings.TrimSpace(c.PublicURL)
	if publicURL == "" {
		return fmt.Errorf("%w: public URL is required", ErrIncompleteR2Config)
	}
	if !strings.HasPrefix(publicURL, "http://") && !strings.HasPrefix(publicURL, "https://") {
		return fmt.Errorf("%w: public URL must start with https:// or http://", ErrInvalidStoragePublicURL)
	}

	return nil
}

// r2S3Client defines the subset of S3 API operations needed by the R2 storage service.
// This interface allows complete deterministic in-memory testing without network calls.
type r2S3Client interface {
	PutObject(ctx context.Context, params *s3.PutObjectInput, optFns ...func(*s3.Options)) (*s3.PutObjectOutput, error)
	DeleteObject(ctx context.Context, params *s3.DeleteObjectInput, optFns ...func(*s3.Options)) (*s3.DeleteObjectOutput, error)
	HeadObject(ctx context.Context, params *s3.HeadObjectInput, optFns ...func(*s3.Options)) (*s3.HeadObjectOutput, error)
	GetObject(ctx context.Context, params *s3.GetObjectInput, optFns ...func(*s3.Options)) (*s3.GetObjectOutput, error)
}

// R2StorageService provides S3-compatible media storage backed by Cloudflare R2.
type R2StorageService struct {
	client    r2S3Client
	bucket    string
	publicURL string
}

// NewR2StorageService creates a new R2StorageService using the AWS SDK for Go v2 S3 client.
func NewR2StorageService(ctx context.Context, cfg R2StorageConfig) (*R2StorageService, error) {
	if err := cfg.Validate(); err != nil {
		return nil, err
	}

	region := strings.TrimSpace(cfg.Region)
	if region == "" {
		region = "auto"
	}

	endpoint := strings.TrimSpace(cfg.Endpoint)
	if endpoint == "" {
		endpoint = fmt.Sprintf("https://%s.r2.cloudflarestorage.com", strings.TrimSpace(cfg.AccountID))
	}

	accessKeyID := strings.TrimSpace(cfg.AccessKeyID)
	secretAccessKey := strings.TrimSpace(cfg.SecretAccessKey)

	awsCfg, err := awsconfig.LoadDefaultConfig(
		ctx,
		awsconfig.WithRegion(region),
		awsconfig.WithCredentialsProvider(credentials.NewStaticCredentialsProvider(
			accessKeyID,
			secretAccessKey,
			"",
		)),
	)
	if err != nil {
		return nil, fmt.Errorf("failed to load AWS configuration for R2: %w", err)
	}

	client := s3.NewFromConfig(awsCfg, func(o *s3.Options) {
		o.BaseEndpoint = aws.String(endpoint)
		o.UsePathStyle = true
	})

	publicURL := strings.TrimRight(strings.TrimSpace(cfg.PublicURL), "/")

	return &R2StorageService{
		client:    client,
		bucket:    strings.TrimSpace(cfg.BucketName),
		publicURL: publicURL,
	}, nil
}

type noopR2Client struct{}

func (n *noopR2Client) PutObject(ctx context.Context, params *s3.PutObjectInput, optFns ...func(*s3.Options)) (*s3.PutObjectOutput, error) {
	return &s3.PutObjectOutput{}, nil
}

func (n *noopR2Client) DeleteObject(ctx context.Context, params *s3.DeleteObjectInput, optFns ...func(*s3.Options)) (*s3.DeleteObjectOutput, error) {
	return &s3.DeleteObjectOutput{}, nil
}

func (n *noopR2Client) HeadObject(ctx context.Context, params *s3.HeadObjectInput, optFns ...func(*s3.Options)) (*s3.HeadObjectOutput, error) {
	return &s3.HeadObjectOutput{}, nil
}

func (n *noopR2Client) GetObject(ctx context.Context, params *s3.GetObjectInput, optFns ...func(*s3.Options)) (*s3.GetObjectOutput, error) {
	return &s3.GetObjectOutput{
		Body: io.NopCloser(strings.NewReader("")),
	}, nil
}

// NewTestR2StorageService constructs an in-memory R2 storage instance suitable for unit tests.
func NewTestR2StorageService(publicURL string, bucket string) *R2StorageService {
	if bucket == "" {
		bucket = "salemx-test"
	}
	if publicURL == "" {
		publicURL = "https://media.salemx.com.ng"
	}
	return &R2StorageService{
		client:    &noopR2Client{},
		bucket:    bucket,
		publicURL: strings.TrimRight(publicURL, "/"),
	}
}

// UploadImage validates, sanitizes, and streams an image asset to R2.
func (s *R2StorageService) UploadImage(
	ctx context.Context,
	file io.Reader,
	filename string,
	folder string,
) (MediaUploadResult, error) {
	return s.UploadObject(ctx, MediaUploadInput{
		File:         file,
		Filename:     filename,
		Folder:       folder,
		ExpectedType: "image",
		SizeBytes:    -1,
	})
}

// UploadAudio validates, sanitizes, and streams an audio asset to R2.
func (s *R2StorageService) UploadAudio(
	ctx context.Context,
	file io.Reader,
	filename string,
	folder string,
) (MediaUploadResult, error) {
	return s.UploadObject(ctx, MediaUploadInput{
		File:         file,
		Filename:     filename,
		Folder:       folder,
		ExpectedType: "audio",
		SizeBytes:    -1,
	})
}

// UploadVideo validates, sanitizes, and streams a video asset to R2.
func (s *R2StorageService) UploadVideo(
	ctx context.Context,
	file io.Reader,
	filename string,
	folder string,
) (MediaUploadResult, error) {
	return s.UploadObject(ctx, MediaUploadInput{
		File:         file,
		Filename:     filename,
		Folder:       folder,
		ExpectedType: "video",
		SizeBytes:    -1,
	})
}

// UploadObjectAtKey stores an object at a stable key, replacing any existing object.
func (s *R2StorageService) UploadObjectAtKey(
	ctx context.Context,
	input MediaUploadInput,
	objectKey string,
) (MediaUploadResult, error) {
	if s == nil || s.client == nil || s.bucket == "" {
		return MediaUploadResult{}, ErrStorageUnavailable
	}
	if input.File == nil {
		return MediaUploadResult{}, ErrEmptyUploadReader
	}
	if input.ExpectedType != "" {
		if err := ValidateMediaExtension(input.Filename, input.ExpectedType); err != nil {
			return MediaUploadResult{}, err
		}
	}

	key := strings.TrimLeft(strings.TrimSpace(objectKey), "/")
	if key == "" {
		return MediaUploadResult{}, ErrInvalidObjectKey
	}

	contentType := strings.TrimSpace(input.ContentType)
	if contentType == "" || contentType == "application/octet-stream" {
		contentType = DetectContentType(input.Filename)
	}

	putInput := &s3.PutObjectInput{
		Bucket:      aws.String(s.bucket),
		Key:         aws.String(key),
		Body:        input.File,
		ContentType: aws.String(contentType),
	}
	if input.SizeBytes > 0 {
		putInput.ContentLength = aws.Int64(input.SizeBytes)
	}
	if _, err := s.client.PutObject(ctx, putInput); err != nil {
		return MediaUploadResult{}, fmt.Errorf("failed to upload object to R2: %w", err)
	}

	return MediaUploadResult{
		URL:       s.PublicURL(key),
		PublicID:  key,
		Key:       key,
		SizeBytes: input.SizeBytes,
	}, nil
}

// UploadObject stores a media object in Cloudflare R2 and returns its delivery URL and object key.
func (s *R2StorageService) UploadObject(
	ctx context.Context,
	input MediaUploadInput,
) (MediaUploadResult, error) {
	if s == nil || s.client == nil || s.bucket == "" {
		return MediaUploadResult{}, ErrStorageUnavailable
	}

	if input.File == nil {
		return MediaUploadResult{}, ErrEmptyUploadReader
	}

	// Validate extension against expected type
	if input.ExpectedType != "" {
		if err := ValidateMediaExtension(input.Filename, input.ExpectedType); err != nil {
			return MediaUploadResult{}, err
		}
	}

	objectKey, err := GenerateObjectKey(input.Folder, input.Filename)
	if err != nil {
		return MediaUploadResult{}, fmt.Errorf("failed to generate object key: %w", err)
	}

	contentType := strings.TrimSpace(input.ContentType)
	if contentType == "" || contentType == "application/octet-stream" {
		contentType = DetectContentType(input.Filename)
	}

	putInput := &s3.PutObjectInput{
		Bucket:      aws.String(s.bucket),
		Key:         aws.String(objectKey),
		Body:        input.File,
		ContentType: aws.String(contentType),
	}

	if input.SizeBytes > 0 {
		putInput.ContentLength = aws.Int64(input.SizeBytes)
	}

	_, err = s.client.PutObject(ctx, putInput)
	if err != nil {
		return MediaUploadResult{}, fmt.Errorf("failed to upload object %q to R2: %w", objectKey, err)
	}

	deliveryURL := s.PublicURL(objectKey)

	return MediaUploadResult{
		URL:       deliveryURL,
		PublicID:  objectKey,
		Key:       objectKey,
		SizeBytes: input.SizeBytes,
	}, nil
}

// DeleteAsset removes an asset from R2.
//
// Legacy Cloudinary URLs or public IDs are safely treated as no-ops.
// If the object does not exist in R2, DeleteAsset returns nil without error
// so compensating transactions and resource replacement never block.
func (s *R2StorageService) DeleteAsset(
	ctx context.Context,
	publicID string,
	resourceType string,
) error {
	if s == nil || s.client == nil || s.bucket == "" {
		return nil
	}

	publicID = strings.TrimSpace(publicID)
	if publicID == "" {
		return nil
	}

	// Skip legacy Cloudinary assets without failing
	if IsLegacyMediaURL(publicID) || IsLegacyCloudinaryID(publicID) {
		return nil
	}

	key := sanitizeKeyForDeletion(publicID)
	if key == "" {
		return nil
	}

	_, err := s.client.DeleteObject(ctx, &s3.DeleteObjectInput{
		Bucket: aws.String(s.bucket),
		Key:    aws.String(key),
	})
	if err != nil {
		if isS3ObjectNotFound(err) {
			return nil
		}
		return fmt.Errorf("failed to delete R2 asset %q: %w", key, err)
	}

	return nil
}

// DownloadObject streams an object directly from Cloudflare R2 to the provided destination writer.
func (s *R2StorageService) DownloadObject(ctx context.Context, objectKey string, destination io.Writer) error {
	if s == nil || s.client == nil || s.bucket == "" {
		return ErrStorageUnavailable
	}
	if destination == nil {
		return errors.New("download destination writer cannot be nil")
	}

	key := strings.TrimLeft(strings.TrimSpace(objectKey), "/")
	if key == "" {
		return ErrInvalidObjectKey
	}

	out, err := s.client.GetObject(ctx, &s3.GetObjectInput{
		Bucket: aws.String(s.bucket),
		Key:    aws.String(key),
	})
	if err != nil {
		return fmt.Errorf("failed to download object %q from R2: %w", key, err)
	}
	defer out.Body.Close()

	if _, err := io.Copy(destination, out.Body); err != nil {
		return fmt.Errorf("failed to stream object %q from R2: %w", key, err)
	}

	return nil
}

// PublicURL returns the public HTTPS URL for an object key without duplicate slashes.
func (s *R2StorageService) PublicURL(objectKey string) string {
	key := strings.TrimLeft(strings.TrimSpace(objectKey), "/")
	base := strings.TrimRight(strings.TrimSpace(s.publicURL), "/")
	if base == "" {
		return key
	}
	return fmt.Sprintf("%s/%s", base, key)
}

// ObjectExists checks whether an object exists in the configured R2 bucket.
func (s *R2StorageService) ObjectExists(ctx context.Context, objectKey string) (bool, error) {
	if s == nil || s.client == nil || s.bucket == "" {
		return false, ErrStorageUnavailable
	}

	key := strings.TrimLeft(strings.TrimSpace(objectKey), "/")
	if key == "" {
		return false, ErrInvalidObjectKey
	}

	_, err := s.client.HeadObject(ctx, &s3.HeadObjectInput{
		Bucket: aws.String(s.bucket),
		Key:    aws.String(key),
	})
	if err != nil {
		if isS3ObjectNotFound(err) {
			return false, nil
		}
		return false, fmt.Errorf("check object existence %q: %w", key, err)
	}

	return true, nil
}

// BucketName returns the configured R2 bucket name.
func (s *R2StorageService) BucketName() string {
	if s == nil {
		return "salemx-r2"
	}
	return s.bucket
}

// GenerateObjectKey produces a unique, collision-resistant, and sanitized object key.
//
// Raw user filenames are never trusted. The key preserves the safe extension
// and incorporates a sanitized base name, Unix millisecond timestamp, and cryptographically
// random hex identifier.
//
// Example: "music/images/track-name-1789774960866-e2cfa780dc29.jpg"
func GenerateObjectKey(folder string, filename string) (string, error) {
	cleanFolder := sanitizeFolder(folder)

	rawBase := filepath.Base(strings.TrimSpace(filename))
	ext := strings.ToLower(filepath.Ext(rawBase))
	baseWithoutExt := strings.TrimSuffix(rawBase, ext)

	sanitizedBase := sanitizeFilenamePart(baseWithoutExt)
	if sanitizedBase == "" {
		sanitizedBase = "asset"
	}
	if len(sanitizedBase) > 40 {
		sanitizedBase = sanitizedBase[:40]
	}

	randBytes := make([]byte, 6)
	if _, err := rand.Read(randBytes); err != nil {
		return "", fmt.Errorf("failed to generate random identifier: %w", err)
	}
	randHex := hex.EncodeToString(randBytes)

	timestamp := time.Now().UnixMilli()

	fileName := fmt.Sprintf("%s-%d-%s%s", sanitizedBase, timestamp, randHex, ext)

	if cleanFolder == "" {
		return fileName, nil
	}

	return fmt.Sprintf("%s/%s", cleanFolder, fileName), nil
}

func sanitizeFolder(folder string) string {
	parts := strings.Split(folder, "/")
	cleanParts := make([]string, 0, len(parts))
	for _, part := range parts {
		cleaned := sanitizeFilenamePart(part)
		if cleaned != "" {
			cleanParts = append(cleanParts, cleaned)
		}
	}
	return strings.Join(cleanParts, "/")
}

func sanitizeFilenamePart(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	var builder strings.Builder
	prevDash := false

	for _, ch := range value {
		isAlphaNum := (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')
		if isAlphaNum {
			builder.WriteRune(ch)
			prevDash = false
		} else if !prevDash && builder.Len() > 0 {
			builder.WriteByte('-')
			prevDash = true
		}
	}

	return strings.Trim(builder.String(), "-")
}

func sanitizeKeyForDeletion(id string) string {
	// If id is a full URL, attempt to extract the key path after the host
	if strings.HasPrefix(id, "http://") || strings.HasPrefix(id, "https://") {
		if parsed, err := url.Parse(id); err == nil {
			return strings.TrimLeft(parsed.Path, "/")
		}
	}
	return strings.TrimLeft(id, "/")
}

// ValidateMediaExtension verifies that the file extension matches the expected media type.
func ValidateMediaExtension(filename string, expectedType string) error {
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(filename)))
	switch expectedType {
	case "image":
		switch ext {
		case ".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg":
			return nil
		default:
			return fmt.Errorf("%w: %q is not a supported image format (allowed: .jpg, .jpeg, .png, .webp, .gif, .svg)", ErrUnsupportedFileType, ext)
		}
	case "audio":
		switch ext {
		case ".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus":
			return nil
		default:
			return fmt.Errorf("%w: %q is not a supported audio format (allowed: .mp3, .wav, .m4a, .aac, .flac, .ogg, .opus)", ErrUnsupportedFileType, ext)
		}
	case "video":
		switch ext {
		case ".mp4", ".webm", ".mov", ".m4v":
			return nil
		default:
			return fmt.Errorf("%w: %q is not a supported video format (allowed: .mp4, .webm, .mov, .m4v)", ErrUnsupportedFileType, ext)
		}
	}
	return nil
}

// DetectContentType inspects the filename extension or standard MIME registry to return a suitable Content-Type.
func DetectContentType(filename string) string {
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(filename)))
	switch ext {
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".png":
		return "image/png"
	case ".webp":
		return "image/webp"
	case ".gif":
		return "image/gif"
	case ".svg":
		return "image/svg+xml"
	case ".ico":
		return "image/x-icon"
	case ".mp3":
		return "audio/mpeg"
	case ".wav":
		return "audio/wav"
	case ".m4a":
		return "audio/mp4"
	case ".aac":
		return "audio/aac"
	case ".flac":
		return "audio/flac"
	case ".ogg":
		return "audio/ogg"
	case ".opus":
		return "audio/opus"
	case ".mp4":
		return "video/mp4"
	case ".webm":
		return "video/webm"
	case ".mov":
		return "video/quicktime"
	}

	if mimeType := mime.TypeByExtension(ext); mimeType != "" {
		return mimeType
	}

	return "application/octet-stream"
}

// IsLegacyMediaURL returns true if the given URL points to legacy Cloudinary infrastructure.
func IsLegacyMediaURL(rawURL string) bool {
	raw := strings.ToLower(strings.TrimSpace(rawURL))
	return strings.Contains(raw, "cloudinary.com") ||
		strings.Contains(raw, "res.cloudinary.com")
}

// IsLegacyCloudinaryID checks whether a public ID identifier originated from Cloudinary.
func IsLegacyCloudinaryID(publicID string) bool {
	raw := strings.ToLower(strings.TrimSpace(publicID))
	return strings.Contains(raw, "cloudinary") ||
		strings.HasPrefix(raw, "v17") ||
		strings.HasPrefix(raw, "v18") ||
		strings.HasPrefix(raw, "v19")
}

// IsManagedR2URL checks whether a URL is hosted on the configured Cloudflare R2 public domain.
func IsManagedR2URL(rawURL string, publicBaseURL string) bool {
	if rawURL == "" || publicBaseURL == "" {
		return false
	}
	base := strings.TrimRight(strings.TrimSpace(publicBaseURL), "/")
	return strings.HasPrefix(strings.TrimSpace(rawURL), base)
}

// Compile-time check that R2StorageService implements MediaStorage.
var _ MediaStorage = (*R2StorageService)(nil)

// CloudinaryService is retained as a compatibility alias pointing to R2StorageService.
type CloudinaryService = R2StorageService

// NewCloudinaryService is retained for backward compatibility with any bootstrap code.
func NewCloudinaryService() (*CloudinaryService, error) {
	return nil, fmt.Errorf("Cloudinary has been decommissioned; please initialize R2StorageService with Cloudflare R2 configuration")
}
