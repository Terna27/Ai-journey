package services

import (
	"bytes"
	"context"
	"errors"
	"io"
	"strings"
	"testing"

	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/smithy-go"
)

type mockR2S3Client struct {
	putObjectFn    func(ctx context.Context, params *s3.PutObjectInput, optFns ...func(*s3.Options)) (*s3.PutObjectOutput, error)
	deleteObjectFn func(ctx context.Context, params *s3.DeleteObjectInput, optFns ...func(*s3.Options)) (*s3.DeleteObjectOutput, error)
	headObjectFn   func(ctx context.Context, params *s3.HeadObjectInput, optFns ...func(*s3.Options)) (*s3.HeadObjectOutput, error)
	getObjectFn    func(ctx context.Context, params *s3.GetObjectInput, optFns ...func(*s3.Options)) (*s3.GetObjectOutput, error)

	putCalls    []*s3.PutObjectInput
	deleteCalls []*s3.DeleteObjectInput
	headCalls   []*s3.HeadObjectInput
	getCalls    []*s3.GetObjectInput
}

func (m *mockR2S3Client) PutObject(ctx context.Context, params *s3.PutObjectInput, optFns ...func(*s3.Options)) (*s3.PutObjectOutput, error) {
	m.putCalls = append(m.putCalls, params)
	if m.putObjectFn != nil {
		return m.putObjectFn(ctx, params, optFns...)
	}
	return &s3.PutObjectOutput{}, nil
}

func (m *mockR2S3Client) DeleteObject(ctx context.Context, params *s3.DeleteObjectInput, optFns ...func(*s3.Options)) (*s3.DeleteObjectOutput, error) {
	m.deleteCalls = append(m.deleteCalls, params)
	if m.deleteObjectFn != nil {
		return m.deleteObjectFn(ctx, params, optFns...)
	}
	return &s3.DeleteObjectOutput{}, nil
}

func (m *mockR2S3Client) HeadObject(ctx context.Context, params *s3.HeadObjectInput, optFns ...func(*s3.Options)) (*s3.HeadObjectOutput, error) {
	m.headCalls = append(m.headCalls, params)
	if m.headObjectFn != nil {
		return m.headObjectFn(ctx, params, optFns...)
	}
	return &s3.HeadObjectOutput{}, nil
}

func (m *mockR2S3Client) GetObject(ctx context.Context, params *s3.GetObjectInput, optFns ...func(*s3.Options)) (*s3.GetObjectOutput, error) {
	m.getCalls = append(m.getCalls, params)
	if m.getObjectFn != nil {
		return m.getObjectFn(ctx, params, optFns...)
	}
	return &s3.GetObjectOutput{
		Body: io.NopCloser(strings.NewReader("")),
	}, nil
}

type mockSmithyAPIError struct {
	code    string
	message string
}

func (e *mockSmithyAPIError) Error() string   { return e.message }
func (e *mockSmithyAPIError) ErrorCode() string { return e.code }
func (e *mockSmithyAPIError) ErrorMessage() string { return e.message }
func (e *mockSmithyAPIError) ErrorFault() smithy.ErrorFault { return smithy.FaultClient }

func TestR2StorageConfigValidate(t *testing.T) {
	tests := []struct {
		name    string
		cfg     R2StorageConfig
		wantErr bool
	}{
		{
			name: "valid with endpoint",
			cfg: R2StorageConfig{
				Endpoint:        "https://account123.r2.cloudflarestorage.com",
				AccessKeyID:     "test-key",
				SecretAccessKey: "test-secret",
				BucketName:      "test-bucket",
				PublicURL:       "https://media.salemx.com",
			},
			wantErr: false,
		},
		{
			name: "valid with account ID",
			cfg: R2StorageConfig{
				AccountID:       "account123",
				AccessKeyID:     "test-key",
				SecretAccessKey: "test-secret",
				BucketName:      "test-bucket",
				PublicURL:       "https://media.salemx.com",
			},
			wantErr: false,
		},
		{
			name: "missing endpoint and account ID",
			cfg: R2StorageConfig{
				AccessKeyID:     "test-key",
				SecretAccessKey: "test-secret",
				BucketName:      "test-bucket",
				PublicURL:       "https://media.salemx.com",
			},
			wantErr: true,
		},
		{
			name: "missing access key",
			cfg: R2StorageConfig{
				AccountID:       "account123",
				SecretAccessKey: "test-secret",
				BucketName:      "test-bucket",
				PublicURL:       "https://media.salemx.com",
			},
			wantErr: true,
		},
		{
			name: "missing secret key",
			cfg: R2StorageConfig{
				AccountID:   "account123",
				AccessKeyID: "test-key",
				BucketName:  "test-bucket",
				PublicURL:   "https://media.salemx.com",
			},
			wantErr: true,
		},
		{
			name: "missing bucket name",
			cfg: R2StorageConfig{
				AccountID:       "account123",
				AccessKeyID:     "test-key",
				SecretAccessKey: "test-secret",
				PublicURL:       "https://media.salemx.com",
			},
			wantErr: true,
		},
		{
			name: "missing public url",
			cfg: R2StorageConfig{
				AccountID:       "account123",
				AccessKeyID:     "test-key",
				SecretAccessKey: "test-secret",
				BucketName:      "test-bucket",
			},
			wantErr: true,
		},
		{
			name: "invalid public url scheme",
			cfg: R2StorageConfig{
				AccountID:       "account123",
				AccessKeyID:     "test-key",
				SecretAccessKey: "test-secret",
				BucketName:      "test-bucket",
				PublicURL:       "media.salemx.com",
			},
			wantErr: true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := tc.cfg.Validate()
			if (err != nil) != tc.wantErr {
				t.Fatalf("Validate() err = %v, wantErr = %v", err, tc.wantErr)
			}
		})
	}
}

func TestPublicURLFormatting(t *testing.T) {
	service := &R2StorageService{
		publicURL: "https://media.salemx.com",
	}

	tests := []struct {
		inputKey string
		wantURL  string
	}{
		{"music/images/track.jpg", "https://media.salemx.com/music/images/track.jpg"},
		{"/music/images/track.jpg", "https://media.salemx.com/music/images/track.jpg"},
		{"///audio/song.mp3", "https://media.salemx.com/audio/song.mp3"},
	}

	for _, tc := range tests {
		got := service.PublicURL(tc.inputKey)
		if got != tc.wantURL {
			t.Errorf("PublicURL(%q) = %q, want %q", tc.inputKey, got, tc.wantURL)
		}
	}

	// Also verify trailing slash on base URL is stripped safely
	serviceTrailing := &R2StorageService{
		publicURL: "https://media.salemx.com/",
	}
	gotTrailing := serviceTrailing.PublicURL("music/images/track.jpg")
	if gotTrailing != "https://media.salemx.com/music/images/track.jpg" {
		t.Errorf("expected clean URL without double slashes, got %q", gotTrailing)
	}
}

func TestGenerateObjectKey(t *testing.T) {
	key, err := GenerateObjectKey("music/images", "My Favorite Song Cover.PNG")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if !strings.HasPrefix(key, "music/images/my-favorite-song-cover-") {
		t.Errorf("key does not have expected prefix: %s", key)
	}
	if !strings.HasSuffix(key, ".png") {
		t.Errorf("key does not preserve extension: %s", key)
	}

	// Test uniqueness
	key2, err := GenerateObjectKey("music/images", "My Favorite Song Cover.PNG")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if key == key2 {
		t.Fatalf("expected unique keys, but both are %q", key)
	}

	// Test empty or special filename
	keyEmpty, err := GenerateObjectKey("test", "   !!!???... ")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !strings.HasPrefix(keyEmpty, "test/asset-") {
		t.Errorf("expected default asset base name, got %s", keyEmpty)
	}
}

func TestValidateMediaExtension(t *testing.T) {
	if err := ValidateMediaExtension("test.jpg", "image"); err != nil {
		t.Errorf("expected .jpg to be valid image: %v", err)
	}
	if err := ValidateMediaExtension("test.mp3", "image"); err == nil {
		t.Errorf("expected .mp3 to be invalid image")
	}

	if err := ValidateMediaExtension("song.mp3", "audio"); err != nil {
		t.Errorf("expected .mp3 to be valid audio: %v", err)
	}
	if err := ValidateMediaExtension("video.mp4", "audio"); err == nil {
		t.Errorf("expected .mp4 to be invalid audio")
	}

	if err := ValidateMediaExtension("reel.mp4", "video"); err != nil {
		t.Errorf("expected .mp4 to be valid video: %v", err)
	}
	if err := ValidateMediaExtension("image.png", "video"); err == nil {
		t.Errorf("expected .png to be invalid video")
	}
}

func TestDetectContentType(t *testing.T) {
	tests := []struct {
		filename string
		wantType string
	}{
		{"cover.jpg", "image/jpeg"},
		{"cover.jpeg", "image/jpeg"},
		{"logo.png", "image/png"},
		{"track.mp3", "audio/mpeg"},
		{"track.wav", "audio/wav"},
		{"video.mp4", "video/mp4"},
		{"unknown.xyz123", "application/octet-stream"},
	}

	for _, tc := range tests {
		got := DetectContentType(tc.filename)
		if got != tc.wantType {
			t.Errorf("DetectContentType(%q) = %q, want %q", tc.filename, got, tc.wantType)
		}
	}
}

func TestUploadOperations(t *testing.T) {
	mockClient := &mockR2S3Client{}
	service := &R2StorageService{
		client:    mockClient,
		bucket:    "salemx-media",
		publicURL: "https://media.salemx.com",
	}

	ctx := context.Background()

	// 1. UploadImage
	imgData := bytes.NewReader([]byte("fake image data"))
	resImg, err := service.UploadImage(ctx, imgData, "artwork.jpg", "music/artwork")
	if err != nil {
		t.Fatalf("UploadImage error: %v", err)
	}
	if !strings.HasPrefix(resImg.URL, "https://media.salemx.com/music/artwork/artwork-") {
		t.Errorf("unexpected image URL: %s", resImg.URL)
	}
	if resImg.PublicID != resImg.Key {
		t.Errorf("expected PublicID to equal Key: %s != %s", resImg.PublicID, resImg.Key)
	}
	if len(mockClient.putCalls) != 1 {
		t.Fatalf("expected 1 put call, got %d", len(mockClient.putCalls))
	}
	if *mockClient.putCalls[0].Bucket != "salemx-media" {
		t.Errorf("expected bucket salemx-media, got %s", *mockClient.putCalls[0].Bucket)
	}
	if *mockClient.putCalls[0].ContentType != "image/jpeg" {
		t.Errorf("expected content-type image/jpeg, got %s", *mockClient.putCalls[0].ContentType)
	}

	// 2. UploadAudio
	audData := bytes.NewReader([]byte("fake audio data"))
	resAud, err := service.UploadAudio(ctx, audData, "master.mp3", "music/audio")
	if err != nil {
		t.Fatalf("UploadAudio error: %v", err)
	}
	if !strings.HasPrefix(resAud.URL, "https://media.salemx.com/music/audio/master-") {
		t.Errorf("unexpected audio URL: %s", resAud.URL)
	}
	if len(mockClient.putCalls) != 2 {
		t.Fatalf("expected 2 put calls, got %d", len(mockClient.putCalls))
	}
	if *mockClient.putCalls[1].ContentType != "audio/mpeg" {
		t.Errorf("expected content-type audio/mpeg, got %s", *mockClient.putCalls[1].ContentType)
	}

	// 3. UploadVideo
	vidData := bytes.NewReader([]byte("fake video data"))
	resVid, err := service.UploadVideo(ctx, vidData, "clip.mp4", "reels/video")
	if err != nil {
		t.Fatalf("UploadVideo error: %v", err)
	}
	if !strings.HasPrefix(resVid.URL, "https://media.salemx.com/reels/video/clip-") {
		t.Errorf("unexpected video URL: %s", resVid.URL)
	}
	if len(mockClient.putCalls) != 3 {
		t.Fatalf("expected 3 put calls, got %d", len(mockClient.putCalls))
	}
	if *mockClient.putCalls[2].ContentType != "video/mp4" {
		t.Errorf("expected content-type video/mp4, got %s", *mockClient.putCalls[2].ContentType)
	}
}

func TestDeleteAsset(t *testing.T) {
	mockClient := &mockR2S3Client{}
	service := &R2StorageService{
		client:    mockClient,
		bucket:    "salemx-media",
		publicURL: "https://media.salemx.com",
	}

	ctx := context.Background()

	// 1. Delete standard R2 asset
	err := service.DeleteAsset(ctx, "music/artwork/cover-123.jpg", "image")
	if err != nil {
		t.Fatalf("unexpected delete error: %v", err)
	}
	if len(mockClient.deleteCalls) != 1 {
		t.Fatalf("expected 1 delete call, got %d", len(mockClient.deleteCalls))
	}
	if *mockClient.deleteCalls[0].Key != "music/artwork/cover-123.jpg" {
		t.Errorf("unexpected delete key: %s", *mockClient.deleteCalls[0].Key)
	}

	// 2. Delete legacy Cloudinary URL (should safely no-op without S3 call)
	err = service.DeleteAsset(ctx, "https://res.cloudinary.com/cpfzlcy8/image/upload/v1234/test.jpg", "image")
	if err != nil {
		t.Fatalf("unexpected legacy delete error: %v", err)
	}
	if len(mockClient.deleteCalls) != 1 {
		t.Errorf("expected no additional delete call for legacy URL, got %d", len(mockClient.deleteCalls))
	}

	// 3. Delete non-existent object returning NoSuchKey
	mockClient.deleteObjectFn = func(ctx context.Context, params *s3.DeleteObjectInput, optFns ...func(*s3.Options)) (*s3.DeleteObjectOutput, error) {
		return nil, &mockSmithyAPIError{code: "NoSuchKey", message: "key not found"}
	}
	err = service.DeleteAsset(ctx, "nonexistent/asset.jpg", "image")
	if err != nil {
		t.Errorf("expected NoSuchKey to be swallowed as non-error, got: %v", err)
	}

	// 4. Delete with real provider failure
	mockClient.deleteObjectFn = func(ctx context.Context, params *s3.DeleteObjectInput, optFns ...func(*s3.Options)) (*s3.DeleteObjectOutput, error) {
		return nil, errors.New("network failure")
	}
	err = service.DeleteAsset(ctx, "real/asset.jpg", "image")
	if err == nil {
		t.Errorf("expected error on real failure, got nil")
	}
}

func TestObjectExists(t *testing.T) {
	mockClient := &mockR2S3Client{}
	service := &R2StorageService{
		client:    mockClient,
		bucket:    "salemx-media",
		publicURL: "https://media.salemx.com",
	}

	ctx := context.Background()

	// Existing object
	exists, err := service.ObjectExists(ctx, "music/artwork/cover.jpg")
	if err != nil || !exists {
		t.Fatalf("expected object to exist: exists=%v, err=%v", exists, err)
	}

	// Missing object (NoSuchKey)
	mockClient.headObjectFn = func(ctx context.Context, params *s3.HeadObjectInput, optFns ...func(*s3.Options)) (*s3.HeadObjectOutput, error) {
		return nil, &mockSmithyAPIError{code: "NotFound", message: "not found"}
	}
	exists, err = service.ObjectExists(ctx, "missing.jpg")
	if err != nil || exists {
		t.Fatalf("expected object not to exist: exists=%v, err=%v", exists, err)
	}
}

func TestLegacyURLHelpers(t *testing.T) {
	if !IsLegacyMediaURL("https://res.cloudinary.com/cpfzlcy8/image/upload/v1234/test.jpg") {
		t.Errorf("expected Cloudinary URL to be recognized as legacy")
	}
	if IsLegacyMediaURL("https://media.salemx.com/music/images/track.jpg") {
		t.Errorf("R2 URL should not be recognized as legacy")
	}

	if !IsManagedR2URL("https://media.salemx.com/music/images/track.jpg", "https://media.salemx.com") {
		t.Errorf("expected R2 URL to be managed")
	}
	if IsManagedR2URL("https://res.cloudinary.com/image.jpg", "https://media.salemx.com") {
		t.Errorf("Cloudinary URL should not be recognized as managed R2")
	}
}

func TestStreamingUpload(t *testing.T) {
	mockClient := &mockR2S3Client{}
	service := &R2StorageService{
		client:    mockClient,
		bucket:    "salemx-media",
		publicURL: "https://media.salemx.com",
	}

	ctx := context.Background()
	pipeReader, pipeWriter := io.Pipe()

	go func() {
		defer pipeWriter.Close()
		_, _ = pipeWriter.Write([]byte("chunk 1\n"))
		_, _ = pipeWriter.Write([]byte("chunk 2\n"))
	}()

	res, err := service.UploadObject(ctx, MediaUploadInput{
		File:         pipeReader,
		Filename:     "streamed.mp3",
		Folder:       "music/audio",
		ExpectedType: "audio",
		SizeBytes:    16,
	})
	if err != nil {
		t.Fatalf("streaming upload failed: %v", err)
	}
	if res.SizeBytes != 16 {
		t.Errorf("expected SizeBytes 16, got %d", res.SizeBytes)
	}
	if len(mockClient.putCalls) != 1 {
		t.Fatalf("expected 1 put call, got %d", len(mockClient.putCalls))
	}
	if *mockClient.putCalls[0].ContentLength != 16 {
		t.Errorf("expected content length 16, got %d", *mockClient.putCalls[0].ContentLength)
	}
}
