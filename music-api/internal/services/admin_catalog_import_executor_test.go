package services

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"os"
	"strings"
	"testing"
	"time"

	"music-api/internal/models"
	"music-api/internal/repository"
)

type catalogImportExecutorTestCatalog struct {
	createReleaseResult AdminCatalogReleaseResult
	createReleaseErr    error
	createReleaseCalls  []AdminCreateReleaseInput

	artworkResult AdminCatalogArtworkResult
	artworkErr    error
	artworkCalls  []AdminUpdateReleaseArtworkInput

	createTrackErrAt int
	createTrackErr   error
	createTrackCalls []AdminCreateTrackInput

	rollbackResult repository.CatalogReleaseRollbackAssets
	rollbackErr    error
	rollbackCalls  []catalogImportExecutorRollbackCall
}

type catalogImportExecutorRollbackCall struct {
	ActorUserID int
	ArtistID    int
	ReleaseID   int
}

func (f *catalogImportExecutorTestCatalog) CreateRelease(
	ctx context.Context,
	actorUserID int,
	in AdminCreateReleaseInput,
) (AdminCatalogReleaseResult, error) {
	f.createReleaseCalls = append(f.createReleaseCalls, in)

	if f.createReleaseErr != nil {
		return AdminCatalogReleaseResult{}, f.createReleaseErr
	}

	return f.createReleaseResult, nil
}

func (f *catalogImportExecutorTestCatalog) UpdateReleaseArtwork(
	ctx context.Context,
	actorUserID int,
	in AdminUpdateReleaseArtworkInput,
) (AdminCatalogArtworkResult, error) {
	f.artworkCalls = append(f.artworkCalls, in)

	if f.artworkErr != nil {
		return AdminCatalogArtworkResult{}, f.artworkErr
	}

	return f.artworkResult, nil
}

func (f *catalogImportExecutorTestCatalog) CreateTrack(
	ctx context.Context,
	actorUserID int,
	in AdminCreateTrackInput,
) (models.Music, error) {
	f.createTrackCalls = append(f.createTrackCalls, in)

	callNumber := len(f.createTrackCalls)

	if f.createTrackErrAt > 0 &&
		callNumber == f.createTrackErrAt {
		if f.createTrackErr != nil {
			return models.Music{}, f.createTrackErr
		}

		return models.Music{},
			errors.New("configured create track failure")
	}

	return models.Music{
		ID:        callNumber,
		SongTitle: in.SongTitle,
		Genre:     in.Genre,
		AudioURL:  in.AudioURL,
		AudioKey:  in.AudioKey,
	}, nil
}

func (f *catalogImportExecutorTestCatalog) RollbackDraftRelease(
	ctx context.Context,
	actorUserID int,
	artistID int,
	releaseID int,
) (repository.CatalogReleaseRollbackAssets, error) {
	f.rollbackCalls = append(
		f.rollbackCalls,
		catalogImportExecutorRollbackCall{
			ActorUserID: actorUserID,
			ArtistID:    artistID,
			ReleaseID:   releaseID,
		},
	)

	if f.rollbackErr != nil {
		return repository.CatalogReleaseRollbackAssets{},
			f.rollbackErr
	}

	return f.rollbackResult, nil
}

type catalogImportExecutorDeleteCall struct {
	PublicID     string
	ResourceType string
}

type catalogImportExecutorTestMedia struct {
	imageResult CloudinaryUploadResult
	imageErr    error
	imageCalls  int

	audioResults []CloudinaryUploadResult
	audioErrAt   int
	audioErr     error
	audioCalls   int

	deleteErrByPublicID map[string]error
	deleteCalls         []catalogImportExecutorDeleteCall
}

func (f *catalogImportExecutorTestMedia) UploadImage(
	ctx context.Context,
	file io.Reader,
	filename string,
	folder string,
) (CloudinaryUploadResult, error) {
	f.imageCalls++

	if _, err := io.Copy(io.Discard, file); err != nil {
		return CloudinaryUploadResult{}, err
	}

	if f.imageErr != nil {
		return CloudinaryUploadResult{}, f.imageErr
	}

	return f.imageResult, nil
}

func (f *catalogImportExecutorTestMedia) UploadAudio(
	ctx context.Context,
	file io.Reader,
	filename string,
	folder string,
) (CloudinaryUploadResult, error) {
	f.audioCalls++

	if _, err := io.Copy(io.Discard, file); err != nil {
		return CloudinaryUploadResult{}, err
	}

	if f.audioErrAt > 0 &&
		f.audioCalls == f.audioErrAt {
		if f.audioErr != nil {
			return CloudinaryUploadResult{}, f.audioErr
		}

		return CloudinaryUploadResult{},
			errors.New("configured audio upload failure")
	}

	index := f.audioCalls - 1

	if index >= 0 && index < len(f.audioResults) {
		return f.audioResults[index], nil
	}

	return CloudinaryUploadResult{
		URL: fmt.Sprintf(
			"https://media.example/audio-%d",
			f.audioCalls,
		),
		PublicID: fmt.Sprintf(
			"audio-%d",
			f.audioCalls,
		),
	}, nil
}

func (f *catalogImportExecutorTestMedia) DeleteAsset(
	ctx context.Context,
	publicID string,
	resourceType string,
) error {
	f.deleteCalls = append(
		f.deleteCalls,
		catalogImportExecutorDeleteCall{
			PublicID:     publicID,
			ResourceType: resourceType,
		},
	)

	if f.deleteErrByPublicID != nil {
		if err := f.deleteErrByPublicID[publicID]; err != nil {
			return err
		}
	}

	return nil
}

func buildCatalogImportExecutorArchive(
	t *testing.T,
) (
	*VerifiedCatalogImportPackage,
	*VerifiedCatalogImportArchive,
	models.CatalogManifestRelease,
) {
	t.Helper()

	return buildCatalogImportExecutorArchiveWithArtwork(
		t,
		catalogImportTestJPEGBytes(),
	)
}

func buildCatalogImportExecutorArchiveWithArtwork(
	t *testing.T,
	artworkBytes []byte,
) (
	*VerifiedCatalogImportPackage,
	*VerifiedCatalogImportArchive,
	models.CatalogManifestRelease,
) {
	t.Helper()

	manifest := strings.Join(
		[]string{
			"release_key,release_title,release_type,release_date,description,artwork_filename,track_number,track_title,genre,audio_filename,audio_key",
			"release-1,Executor Release,ALBUM,2026-09-16,Executor test release,artwork/cover.jpg,1,Track One,Afrobeats,masters/01.wav,track-one",
			"release-1,Executor Release,ALBUM,2026-09-16,Executor test release,artwork/cover.jpg,2,Track Two,Afrobeats,masters/02.wav,track-two",
		},
		"\n",
	) + "\n"

	var buffer bytes.Buffer

	writer := zip.NewWriter(&buffer)

	files := map[string]string{
		"catalog.csv":       manifest,
		"artwork/cover.jpg": string(artworkBytes),
		"masters/01.wav":    string(catalogImportTestWAVBytes("fake track one bytes")),
		"masters/02.wav":    string(catalogImportTestWAVBytes("fake track two bytes")),
	}

	for _, name := range []string{
		"catalog.csv",
		"artwork/cover.jpg",
		"masters/01.wav",
		"masters/02.wav",
	} {
		entry, err := writer.Create(name)
		if err != nil {
			t.Fatalf("create ZIP entry %q: %v", name, err)
		}

		if _, err := entry.Write(
			[]byte(files[name]),
		); err != nil {
			t.Fatalf("write ZIP entry %q: %v", name, err)
		}
	}

	if err := writer.Close(); err != nil {
		t.Fatalf("close ZIP writer: %v", err)
	}

	temp, err := os.CreateTemp(
		"",
		"catalog-executor-test-*.zip",
	)
	if err != nil {
		t.Fatalf("create temp ZIP: %v", err)
	}

	if _, err := temp.Write(buffer.Bytes()); err != nil {
		temp.Close()
		os.Remove(temp.Name())
		t.Fatalf("write temp ZIP: %v", err)
	}

	if _, err := temp.Seek(0, io.SeekStart); err != nil {
		temp.Close()
		os.Remove(temp.Name())
		t.Fatalf("rewind temp ZIP: %v", err)
	}

	preflight, err := PreflightCatalogPackage(
		temp,
		int64(buffer.Len()),
	)
	if err != nil {
		temp.Close()
		os.Remove(temp.Name())
		t.Fatalf("preflight executor ZIP: %v", err)
	}

	if !preflight.Valid {
		temp.Close()
		os.Remove(temp.Name())
		t.Fatalf(
			"executor ZIP must pass package preflight: %#v",
			preflight,
		)
	}

	if _, err := temp.Seek(0, io.SeekStart); err != nil {
		temp.Close()
		os.Remove(temp.Name())
		t.Fatalf("rewind verified temp ZIP: %v", err)
	}

	pkg := &VerifiedCatalogImportPackage{
		File:      temp,
		SizeBytes: int64(buffer.Len()),
		Preflight: preflight,
		tempPath:  temp.Name(),
	}

	archive, err := OpenVerifiedCatalogImportArchive(pkg)
	if err != nil {
		pkg.Close()
		t.Fatalf("open verified archive: %v", err)
	}

	release, err := archive.Release("release-1")
	if err != nil {
		pkg.Close()
		t.Fatalf("load release from archive: %v", err)
	}

	return pkg, archive, release
}

func newCatalogImportExecutorSagaFixture(
	t *testing.T,
) (
	*VerifiedCatalogImportPackage,
	*VerifiedCatalogImportArchive,
	models.CatalogManifestRelease,
	*catalogImportExecutorTestCatalog,
	*catalogImportExecutorTestMedia,
	*AdminCatalogImportExecutor,
) {
	t.Helper()

	pkg, archive, release :=
		buildCatalogImportExecutorArchive(t)

	catalog := &catalogImportExecutorTestCatalog{
		createReleaseResult: AdminCatalogReleaseResult{
			Release: models.Release{
				ID:          501,
				ArtistID:    4,
				Title:       release.Title,
				ReleaseType: release.ReleaseType,
				IsPublished: false,
			},
		},
	}

	media := &catalogImportExecutorTestMedia{
		imageResult: CloudinaryUploadResult{
			URL:      "https://media.example/cover",
			PublicID: "cover-501",
		},
		audioResults: []CloudinaryUploadResult{
			{
				URL:      "https://media.example/track-1",
				PublicID: "audio-1",
			},
			{
				URL:      "https://media.example/track-2",
				PublicID: "audio-2",
			},
		},
	}

	executor := NewAdminCatalogImportExecutor(
		nil,
		catalog,
		media,
		nil,
	)

	return pkg, archive, release, catalog, media, executor
}

func catalogImportTestJPEGBytes() []byte {
	img := image.NewRGBA(
		image.Rect(
			0,
			0,
			CatalogArtworkMinDimension,
			CatalogArtworkMinDimension,
		),
	)

	fill := color.RGBA{
		R: 32,
		G: 48,
		B: 64,
		A: 255,
	}

	for y := 0; y < CatalogArtworkMinDimension; y++ {
		for x := 0; x < CatalogArtworkMinDimension; x++ {
			img.SetRGBA(x, y, fill)
		}
	}

	var buffer bytes.Buffer

	if err := jpeg.Encode(
		&buffer,
		img,
		&jpeg.Options{
			Quality: 85,
		},
	); err != nil {
		panic(
			"encode catalog import test JPEG: " +
				err.Error(),
		)
	}

	return buffer.Bytes()
}

func catalogImportTestWAVBytes(label string) []byte {
	payload := []byte(label)

	size := uint32(4 + 8 + 16 + 8 + len(payload))

	data := make(
		[]byte,
		44+len(payload),
	)

	copy(data[0:4], "RIFF")

	data[4] = byte(size)
	data[5] = byte(size >> 8)
	data[6] = byte(size >> 16)
	data[7] = byte(size >> 24)

	copy(data[8:12], "WAVE")
	copy(data[12:16], "fmt ")

	data[16] = 16

	// PCM, mono, 8 kHz, 8-bit. These fields make the fixture structurally
	// recognizable while keeping it tiny and deterministic.
	data[20] = 1
	data[22] = 1

	sampleRate := uint32(8000)
	data[24] = byte(sampleRate)
	data[25] = byte(sampleRate >> 8)
	data[26] = byte(sampleRate >> 16)
	data[27] = byte(sampleRate >> 24)

	byteRate := uint32(8000)
	data[28] = byte(byteRate)
	data[29] = byte(byteRate >> 8)
	data[30] = byte(byteRate >> 16)
	data[31] = byte(byteRate >> 24)

	data[32] = 1
	data[34] = 8

	copy(data[36:40], "data")

	payloadSize := uint32(len(payload))
	data[40] = byte(payloadSize)
	data[41] = byte(payloadSize >> 8)
	data[42] = byte(payloadSize >> 16)
	data[43] = byte(payloadSize >> 24)

	copy(data[44:], payload)

	return data
}

func TestAdminCatalogImportExecutorImportReleaseSuccess(
	t *testing.T,
) {
	pkg, archive, release, catalog, media, executor :=
		newCatalogImportExecutorSagaFixture(t)
	defer pkg.Close()

	result, err := executor.importCatalogRelease(
		context.Background(),
		91,
		4,
		archive,
		release,
	)
	if err != nil {
		t.Fatalf("unexpected import error: %v", err)
	}

	if result.Release.ID != 501 {
		t.Fatalf(
			"expected release id 501, got %d",
			result.Release.ID,
		)
	}

	if result.Release.IsPublished {
		t.Fatal("bulk-imported release must remain unpublished")
	}

	if result.ImportedTracks != 2 {
		t.Fatalf(
			"expected 2 imported tracks, got %d",
			result.ImportedTracks,
		)
	}

	if len(catalog.createReleaseCalls) != 1 {
		t.Fatalf(
			"expected 1 release creation, got %d",
			len(catalog.createReleaseCalls),
		)
	}

	if len(catalog.artworkCalls) != 1 {
		t.Fatalf(
			"expected 1 artwork persistence, got %d",
			len(catalog.artworkCalls),
		)
	}

	if len(catalog.createTrackCalls) != 2 {
		t.Fatalf(
			"expected 2 track creations, got %d",
			len(catalog.createTrackCalls),
		)
	}

	if len(catalog.rollbackCalls) != 0 {
		t.Fatalf(
			"successful import must not rollback: %#v",
			catalog.rollbackCalls,
		)
	}

	if len(media.deleteCalls) != 0 {
		t.Fatalf(
			"successful import must not delete assets: %#v",
			media.deleteCalls,
		)
	}

	if catalog.createTrackCalls[0].AudioKey != "track-one" ||
		catalog.createTrackCalls[1].AudioKey != "track-two" {
		t.Fatalf(
			"audio keys not preserved: %#v",
			catalog.createTrackCalls,
		)
	}
}

func TestAdminCatalogImportExecutorRejectsDisguisedArtworkBeforeUpload(
	t *testing.T,
) {
	pkg, archive, release :=
		buildCatalogImportExecutorArchiveWithArtwork(
			t,
			[]byte(
				"this is not actually a JPEG image",
			),
		)
	defer pkg.Close()

	catalog := &catalogImportExecutorTestCatalog{
		createReleaseResult: AdminCatalogReleaseResult{
			Release: models.Release{
				ID:          501,
				ArtistID:    4,
				Title:       release.Title,
				ReleaseType: release.ReleaseType,
				IsPublished: false,
			},
		},
	}

	media := &catalogImportExecutorTestMedia{
		imageResult: CloudinaryUploadResult{
			URL:      "https://media.example/cover",
			PublicID: "cover-501",
		},
	}

	executor := NewAdminCatalogImportExecutor(
		nil,
		catalog,
		media,
		nil,
	)

	_, err := executor.importCatalogRelease(
		context.Background(),
		91,
		4,
		archive,
		release,
	)
	if err == nil {
		t.Fatal(
			"expected disguised artwork validation failure",
		)
	}

	if !errors.Is(
		err,
		ErrCatalogMediaInvalid,
	) {
		t.Fatalf(
			"expected ErrCatalogMediaInvalid, got %v",
			err,
		)
	}

	if isCatalogImportFatal(err) {
		t.Fatalf(
			"media validation failure must remain item-local, got fatal error: %v",
			err,
		)
	}

	if len(catalog.createReleaseCalls) != 1 {
		t.Fatalf(
			"release creation calls = %d, want 1",
			len(catalog.createReleaseCalls),
		)
	}

	if media.imageCalls != 0 {
		t.Fatalf(
			"image upload calls = %d, want 0",
			media.imageCalls,
		)
	}

	if len(catalog.artworkCalls) != 0 {
		t.Fatalf(
			"artwork persistence calls = %d, want 0",
			len(catalog.artworkCalls),
		)
	}

	if media.audioCalls != 0 {
		t.Fatalf(
			"audio upload calls = %d, want 0",
			media.audioCalls,
		)
	}

	if len(catalog.createTrackCalls) != 0 {
		t.Fatalf(
			"track creation calls = %d, want 0",
			len(catalog.createTrackCalls),
		)
	}

	if len(catalog.rollbackCalls) != 1 {
		t.Fatalf(
			"rollback calls = %d, want 1",
			len(catalog.rollbackCalls),
		)
	}

	rollback := catalog.rollbackCalls[0]

	if rollback.ActorUserID != 91 ||
		rollback.ArtistID != 4 ||
		rollback.ReleaseID != 501 {
		t.Fatalf(
			"unexpected rollback call: %#v",
			rollback,
		)
	}

	if len(media.deleteCalls) != 0 {
		t.Fatalf(
			"remote delete calls = %d, want 0 because no media was uploaded",
			len(media.deleteCalls),
		)
	}
}

func TestAdminCatalogImportExecutorArtworkUploadFailureRollsBack(
	t *testing.T,
) {
	pkg, archive, release, catalog, media, executor :=
		newCatalogImportExecutorSagaFixture(t)
	defer pkg.Close()

	uploadErr := errors.New("artwork provider unavailable")
	media.imageErr = uploadErr

	_, err := executor.importCatalogRelease(
		context.Background(),
		91,
		4,
		archive,
		release,
	)

	if !errors.Is(err, uploadErr) {
		t.Fatalf(
			"expected artwork upload error, got %v",
			err,
		)
	}

	if len(catalog.rollbackCalls) != 1 {
		t.Fatalf(
			"expected one rollback, got %d",
			len(catalog.rollbackCalls),
		)
	}

	if len(catalog.artworkCalls) != 0 {
		t.Fatal("artwork must not be persisted after upload failure")
	}

	if len(catalog.createTrackCalls) != 0 {
		t.Fatal("tracks must not be attempted after artwork failure")
	}
}

func TestAdminCatalogImportExecutorArtworkPersistenceFailureCleansUpload(
	t *testing.T,
) {
	pkg, archive, release, catalog, media, executor :=
		newCatalogImportExecutorSagaFixture(t)
	defer pkg.Close()

	persistErr := errors.New("artwork database failure")
	catalog.artworkErr = persistErr

	_, err := executor.importCatalogRelease(
		context.Background(),
		91,
		4,
		archive,
		release,
	)

	if !errors.Is(err, persistErr) {
		t.Fatalf(
			"expected artwork persistence error, got %v",
			err,
		)
	}

	if len(catalog.rollbackCalls) != 1 {
		t.Fatalf(
			"expected one release rollback, got %d",
			len(catalog.rollbackCalls),
		)
	}

	if len(media.deleteCalls) != 1 {
		t.Fatalf(
			"expected unpersisted artwork cleanup, got %#v",
			media.deleteCalls,
		)
	}

	if media.deleteCalls[0].PublicID != "cover-501" ||
		media.deleteCalls[0].ResourceType != "image" {
		t.Fatalf(
			"unexpected artwork cleanup: %#v",
			media.deleteCalls[0],
		)
	}
}

func TestAdminCatalogImportExecutorSecondTrackUploadFailureCompensates(
	t *testing.T,
) {
	pkg, archive, release, catalog, media, executor :=
		newCatalogImportExecutorSagaFixture(t)
	defer pkg.Close()

	uploadErr := errors.New("second audio upload failed")

	media.audioErrAt = 2
	media.audioErr = uploadErr

	catalog.rollbackResult =
		repository.CatalogReleaseRollbackAssets{
			CoverImagePublicID: "cover-501",
			AudioPublicIDs: []string{
				"audio-1",
			},
		}

	_, err := executor.importCatalogRelease(
		context.Background(),
		91,
		4,
		archive,
		release,
	)

	if !errors.Is(err, uploadErr) {
		t.Fatalf(
			"expected second-track upload error, got %v",
			err,
		)
	}

	if len(catalog.createTrackCalls) != 1 {
		t.Fatalf(
			"expected only track 1 persisted, got %d calls",
			len(catalog.createTrackCalls),
		)
	}

	if len(catalog.rollbackCalls) != 1 {
		t.Fatalf(
			"expected one release rollback, got %d",
			len(catalog.rollbackCalls),
		)
	}

	if len(media.deleteCalls) != 2 {
		t.Fatalf(
			"expected artwork + track 1 cleanup, got %#v",
			media.deleteCalls,
		)
	}

	if media.deleteCalls[0].PublicID != "cover-501" ||
		media.deleteCalls[0].ResourceType != "image" {
		t.Fatalf(
			"unexpected first cleanup: %#v",
			media.deleteCalls[0],
		)
	}

	if media.deleteCalls[1].PublicID != "audio-1" ||
		media.deleteCalls[1].ResourceType != "video" {
		t.Fatalf(
			"unexpected second cleanup: %#v",
			media.deleteCalls[1],
		)
	}
}

func TestAdminCatalogImportExecutorTrackPersistenceFailureCleansUnpersistedAudio(
	t *testing.T,
) {
	pkg, archive, release, catalog, media, executor :=
		newCatalogImportExecutorSagaFixture(t)
	defer pkg.Close()

	persistErr := errors.New("track 2 database failure")

	catalog.createTrackErrAt = 2
	catalog.createTrackErr = persistErr
	catalog.rollbackResult =
		repository.CatalogReleaseRollbackAssets{
			CoverImagePublicID: "cover-501",
			AudioPublicIDs: []string{
				"audio-1",
			},
		}

	_, err := executor.importCatalogRelease(
		context.Background(),
		91,
		4,
		archive,
		release,
	)

	if !errors.Is(err, persistErr) {
		t.Fatalf(
			"expected track persistence error, got %v",
			err,
		)
	}

	if len(catalog.rollbackCalls) != 1 {
		t.Fatalf(
			"expected one rollback, got %d",
			len(catalog.rollbackCalls),
		)
	}

	if len(media.deleteCalls) != 3 {
		t.Fatalf(
			"expected unpersisted track 2 plus rolled-back artwork/track 1 cleanup, got %#v",
			media.deleteCalls,
		)
	}

	if media.deleteCalls[0].PublicID != "audio-2" ||
		media.deleteCalls[0].ResourceType != "video" {
		t.Fatalf(
			"track 2 must be cleaned before rollback assets: %#v",
			media.deleteCalls,
		)
	}

	if media.deleteCalls[1].PublicID != "cover-501" {
		t.Fatalf(
			"expected persisted artwork cleanup second, got %#v",
			media.deleteCalls,
		)
	}

	if media.deleteCalls[2].PublicID != "audio-1" {
		t.Fatalf(
			"expected persisted track 1 cleanup third, got %#v",
			media.deleteCalls,
		)
	}
}

func TestAdminCatalogImportExecutorRollbackFailureIsSurfaced(
	t *testing.T,
) {
	pkg, archive, release, catalog, media, executor :=
		newCatalogImportExecutorSagaFixture(t)
	defer pkg.Close()

	uploadErr := errors.New("artwork upload failed")
	rollbackErr := errors.New("rollback database failure")

	media.imageErr = uploadErr
	catalog.rollbackErr = rollbackErr

	_, err := executor.importCatalogRelease(
		context.Background(),
		91,
		4,
		archive,
		release,
	)

	if !errors.Is(err, uploadErr) {
		t.Fatalf(
			"original failure must be preserved, got %v",
			err,
		)
	}

	if !errors.Is(err, rollbackErr) {
		t.Fatalf(
			"rollback failure must be surfaced, got %v",
			err,
		)
	}

	if len(catalog.rollbackCalls) != 1 {
		t.Fatalf(
			"expected one rollback attempt, got %d",
			len(catalog.rollbackCalls),
		)
	}
}

func TestAdminCatalogImportExecutorCleanupFailureIsSurfaced(
	t *testing.T,
) {
	pkg, archive, release, catalog, media, executor :=
		newCatalogImportExecutorSagaFixture(t)
	defer pkg.Close()

	uploadErr := errors.New("second audio upload failed")
	cleanupErr := errors.New("cloudinary delete failed")

	media.audioErrAt = 2
	media.audioErr = uploadErr
	media.deleteErrByPublicID = map[string]error{
		"audio-1": cleanupErr,
	}

	catalog.rollbackResult =
		repository.CatalogReleaseRollbackAssets{
			CoverImagePublicID: "cover-501",
			AudioPublicIDs: []string{
				"audio-1",
			},
		}

	_, err := executor.importCatalogRelease(
		context.Background(),
		91,
		4,
		archive,
		release,
	)

	if !errors.Is(err, uploadErr) {
		t.Fatalf(
			"original failure must be preserved, got %v",
			err,
		)
	}

	if !errors.Is(err, cleanupErr) {
		t.Fatalf(
			"cleanup failure must be surfaced, got %v",
			err,
		)
	}

	if len(media.deleteCalls) != 2 {
		t.Fatalf(
			"all rollback assets should be attempted despite cleanup failure: %#v",
			media.deleteCalls,
		)
	}
}

func TestAdminCatalogImportExecutorInvalidCreatedReleaseIDIsInvariantFailure(
	t *testing.T,
) {
	pkg, archive, release, catalog, media, executor :=
		newCatalogImportExecutorSagaFixture(t)
	defer pkg.Close()

	catalog.createReleaseResult.Release.ID = 0

	_, err := executor.importCatalogRelease(
		context.Background(),
		91,
		4,
		archive,
		release,
	)

	if !errors.Is(
		err,
		ErrCatalogImportExecutionInvariant,
	) {
		t.Fatalf(
			"expected execution invariant error, got %v",
			err,
		)
	}

	if len(catalog.rollbackCalls) != 0 {
		t.Fatal(
			"cannot safely rollback without a valid release id",
		)
	}

	if media.imageCalls != 0 ||
		media.audioCalls != 0 {
		t.Fatal(
			"media work must not start after invalid release result",
		)
	}
}

var _ CatalogImportCatalogService = (*catalogImportExecutorTestCatalog)(nil)

var _ CatalogImportMediaStore = (*catalogImportExecutorTestMedia)(nil)

// catalogImportExecutorTestRepository is an in-memory execution-state boundary
// for coordinator tests. It deliberately models only the state transitions
// required by CatalogImportExecutionRepository.
type catalogImportExecutorTestRepository struct {
	importResult models.CatalogImport
	items        []models.CatalogImportItem

	getErr         error
	listErr        error
	beginErr       error
	beginItemErrAt int
	beginItemErr   error
	completeErrAt  int
	completeErr    error
	failErrAt      int
	failErr        error
	finishErr      error

	getCalls       int
	listCalls      int
	beginCalls     []repository.BeginCatalogImportExecutionInput
	beginItemCalls []repository.BeginCatalogImportItemInput
	completeCalls  []repository.CompleteCatalogImportItemInput
	failCalls      []repository.FailCatalogImportItemInput
	finishCalls    []repository.FinishCatalogImportExecutionInput
}

func (f *catalogImportExecutorTestRepository) GetCatalogImport(
	ctx context.Context,
	importID int64,
) (models.CatalogImport, error) {
	f.getCalls++

	if f.getErr != nil {
		return models.CatalogImport{}, f.getErr
	}

	return f.importResult, nil
}

func (f *catalogImportExecutorTestRepository) ListCatalogImportItems(
	ctx context.Context,
	importID int64,
) ([]models.CatalogImportItem, error) {
	f.listCalls++

	if f.listErr != nil {
		return nil, f.listErr
	}

	result := make(
		[]models.CatalogImportItem,
		len(f.items),
	)
	copy(result, f.items)

	return result, nil
}

func (f *catalogImportExecutorTestRepository) BeginCatalogImportExecution(
	ctx context.Context,
	input repository.BeginCatalogImportExecutionInput,
) (models.CatalogImport, error) {
	f.beginCalls = append(f.beginCalls, input)

	if f.beginErr != nil {
		return models.CatalogImport{}, f.beginErr
	}

	f.importResult.Status =
		models.CatalogImportStatusImporting

	return f.importResult, nil
}

func (f *catalogImportExecutorTestRepository) BeginCatalogImportItem(
	ctx context.Context,
	input repository.BeginCatalogImportItemInput,
) (models.CatalogImportItem, error) {
	f.beginItemCalls = append(
		f.beginItemCalls,
		input,
	)

	callNumber := len(f.beginItemCalls)

	if f.beginItemErrAt > 0 &&
		callNumber == f.beginItemErrAt {
		if f.beginItemErr != nil {
			return models.CatalogImportItem{},
				f.beginItemErr
		}

		return models.CatalogImportItem{},
			errors.New("configured begin item failure")
	}

	for index := range f.items {
		if f.items[index].ID == input.ItemID &&
			f.items[index].ImportID == input.ImportID {
			if f.items[index].Status !=
				models.CatalogImportItemStatusValid {
				return models.CatalogImportItem{},
					repository.ErrCatalogImportItemStateConflict
			}

			f.items[index].Status =
				models.CatalogImportItemStatusImporting

			return f.items[index], nil
		}
	}

	return models.CatalogImportItem{},
		repository.ErrCatalogImportItemNotFound
}

func (f *catalogImportExecutorTestRepository) CompleteCatalogImportItem(
	ctx context.Context,
	input repository.CompleteCatalogImportItemInput,
) (models.CatalogImportItem, error) {
	f.completeCalls = append(
		f.completeCalls,
		input,
	)

	callNumber := len(f.completeCalls)

	if f.completeErrAt > 0 &&
		callNumber == f.completeErrAt {
		if f.completeErr != nil {
			return models.CatalogImportItem{},
				f.completeErr
		}

		return models.CatalogImportItem{},
			errors.New("configured complete item failure")
	}

	for index := range f.items {
		if f.items[index].ID != input.ItemID ||
			f.items[index].ImportID != input.ImportID {
			continue
		}

		if f.items[index].Status !=
			models.CatalogImportItemStatusImporting {
			return models.CatalogImportItem{},
				repository.ErrCatalogImportItemStateConflict
		}

		if f.items[index].ExpectedTrackCount !=
			input.ImportedTrackCount {
			return models.CatalogImportItem{},
				repository.ErrCatalogImportItemStateConflict
		}

		releaseID := input.ReleaseID

		f.items[index].Status =
			models.CatalogImportItemStatusImported
		f.items[index].ReleaseID = &releaseID
		f.items[index].ErrorMessage = nil

		f.importResult.ImportedReleases++
		f.importResult.ImportedTracks +=
			input.ImportedTrackCount

		return f.items[index], nil
	}

	return models.CatalogImportItem{},
		repository.ErrCatalogImportItemNotFound
}

func (f *catalogImportExecutorTestRepository) FailCatalogImportItem(
	ctx context.Context,
	input repository.FailCatalogImportItemInput,
) (models.CatalogImportItem, error) {
	f.failCalls = append(f.failCalls, input)

	callNumber := len(f.failCalls)

	if f.failErrAt > 0 &&
		callNumber == f.failErrAt {
		if f.failErr != nil {
			return models.CatalogImportItem{},
				f.failErr
		}

		return models.CatalogImportItem{},
			errors.New("configured fail item failure")
	}

	for index := range f.items {
		if f.items[index].ID != input.ItemID ||
			f.items[index].ImportID != input.ImportID {
			continue
		}

		if f.items[index].Status !=
			models.CatalogImportItemStatusImporting {
			return models.CatalogImportItem{},
				repository.ErrCatalogImportItemStateConflict
		}

		message := input.ErrorMessage

		f.items[index].Status =
			models.CatalogImportItemStatusFailed
		f.items[index].ReleaseID = nil
		f.items[index].ErrorMessage = &message

		f.importResult.FailedItems++

		return f.items[index], nil
	}

	return models.CatalogImportItem{},
		repository.ErrCatalogImportItemNotFound
}

func (f *catalogImportExecutorTestRepository) FinishCatalogImportExecution(
	ctx context.Context,
	input repository.FinishCatalogImportExecutionInput,
) (models.CatalogImport, error) {
	f.finishCalls = append(f.finishCalls, input)

	if f.finishErr != nil {
		return models.CatalogImport{}, f.finishErr
	}

	importedReleases := 0
	importedTracks := 0
	failedItems := 0

	for _, item := range f.items {
		switch item.Status {
		case models.CatalogImportItemStatusImported:
			importedReleases++
			importedTracks +=
				item.ExpectedTrackCount

		case models.CatalogImportItemStatusFailed:
			failedItems++

		default:
			return models.CatalogImport{},
				repository.ErrCatalogImportStateConflict
		}
	}

	f.importResult.ImportedReleases =
		importedReleases
	f.importResult.ImportedTracks =
		importedTracks
	f.importResult.FailedItems =
		failedItems
	f.importResult.ErrorSummary =
		input.ErrorSummary

	if failedItems > 0 {
		f.importResult.Status =
			models.CatalogImportStatusFailed
	} else {
		f.importResult.Status =
			models.CatalogImportStatusCompleted
		f.importResult.ErrorSummary = nil
	}

	return f.importResult, nil
}

func buildCatalogImportCoordinatorZIP(
	t *testing.T,
) []byte {
	t.Helper()

	return buildCatalogImportCoordinatorZIPWithAudioA(
		t,
		catalogImportTestWAVBytes(
			"coordinator audio a",
		),
	)
}

func buildCatalogImportCoordinatorZIPWithAudioA(
	t *testing.T,
	audioA []byte,
) []byte {
	t.Helper()

	manifest := strings.Join(
		[]string{
			"release_key,release_title,release_type,release_date,description,artwork_filename,track_number,track_title,genre,audio_filename,audio_key",
			"release-a,Release A,SINGLE,2026-09-16,First release,artwork/a.jpg,1,Track A,Afrobeats,masters/a.wav,track-a",
			"release-b,Release B,SINGLE,2026-09-16,Second release,artwork/b.jpg,1,Track B,Afrobeats,masters/b.wav,track-b",
		},
		"\n",
	) + "\n"

	var buffer bytes.Buffer

	writer := zip.NewWriter(&buffer)

	files := []struct {
		Name string
		Body string
	}{
		{
			Name: "catalog.csv",
			Body: manifest,
		},
		{
			Name: "artwork/a.jpg",
			Body: string(
				catalogImportTestJPEGBytes(),
			),
		},
		{
			Name: "artwork/b.jpg",
			Body: string(
				catalogImportTestJPEGBytes(),
			),
		},
		{
			Name: "masters/a.wav",
			Body: string(audioA),
		},
		{
			Name: "masters/b.wav",
			Body: string(
				catalogImportTestWAVBytes(
					"coordinator audio b",
				),
			),
		},
	}

	for _, file := range files {
		entry, err := writer.Create(file.Name)
		if err != nil {
			t.Fatalf(
				"create coordinator ZIP entry %q: %v",
				file.Name,
				err,
			)
		}

		if _, err := entry.Write(
			[]byte(file.Body),
		); err != nil {
			t.Fatalf(
				"write coordinator ZIP entry %q: %v",
				file.Name,
				err,
			)
		}
	}

	if err := writer.Close(); err != nil {
		t.Fatalf(
			"close coordinator ZIP: %v",
			err,
		)
	}

	return buffer.Bytes()
}

func newCatalogImportCoordinatorFixture(
	t *testing.T,
) (
	*catalogImportExecutorTestRepository,
	*catalogImportExecutorTestCatalog,
	*catalogImportExecutorTestMedia,
	*catalogImportPackageTestStorage,
	*AdminCatalogImportExecutor,
) {
	t.Helper()

	return newCatalogImportCoordinatorFixtureWithPackage(
		t,
		buildCatalogImportCoordinatorZIP(t),
	)
}

func newCatalogImportCoordinatorFixtureWithPackage(
	t *testing.T,
	packageBytes []byte,
) (
	*catalogImportExecutorTestRepository,
	*catalogImportExecutorTestCatalog,
	*catalogImportExecutorTestMedia,
	*catalogImportPackageTestStorage,
	*AdminCatalogImportExecutor,
) {
	t.Helper()

	sum := sha256.Sum256(packageBytes)
	digest := hex.EncodeToString(sum[:])

	objectKey :=
		"catalog-imports/700/" +
			digest +
			".zip"

	sizeBytes := int64(len(packageBytes))
	stagedAt := time.Now().UTC()

	repo := &catalogImportExecutorTestRepository{
		importResult: models.CatalogImport{
			ID:               700,
			ArtistID:         4,
			CreatedByUserID:  91,
			Status:           models.CatalogImportStatusReady,
			OriginalFilename: "catalog.zip",
			PackageObjectKey: &objectKey,
			PackageSHA256:    &digest,
			PackageSizeBytes: &sizeBytes,
			PackageStagedAt:  &stagedAt,
			TotalReleases:    2,
			TotalTracks:      2,
			ImportedReleases: 0,
			ImportedTracks:   0,
			FailedItems:      0,
		},
		items: []models.CatalogImportItem{
			{
				ID:                 701,
				ImportID:           700,
				ManifestReleaseKey: "release-a",
				ReleaseTitle:       "Release A",
				ReleaseType:        models.ReleaseTypeSingle,
				Status:             models.CatalogImportItemStatusValid,
				ExpectedTrackCount: 1,
			},
			{
				ID:                 702,
				ImportID:           700,
				ManifestReleaseKey: "release-b",
				ReleaseTitle:       "Release B",
				ReleaseType:        models.ReleaseTypeSingle,
				Status:             models.CatalogImportItemStatusValid,
				ExpectedTrackCount: 1,
			},
		},
	}

	catalog := &catalogImportExecutorTestCatalog{
		createReleaseResult: AdminCatalogReleaseResult{
			Release: models.Release{
				ID:          801,
				ArtistID:    4,
				IsPublished: false,
			},
		},
	}

	media := &catalogImportExecutorTestMedia{
		imageResult: CloudinaryUploadResult{
			URL:      "https://media.example/artwork",
			PublicID: "coordinator-artwork",
		},
		audioResults: []CloudinaryUploadResult{
			{
				URL:      "https://media.example/audio-a",
				PublicID: "coordinator-audio-a",
			},
			{
				URL:      "https://media.example/audio-b",
				PublicID: "coordinator-audio-b",
			},
		},
	}

	storage := &catalogImportPackageTestStorage{
		object: PrivateObjectReader{
			ObjectKey: objectKey,
			SizeBytes: sizeBytes,
			Body: io.NopCloser(
				bytes.NewReader(packageBytes),
			),
		},
	}

	executor := NewAdminCatalogImportExecutor(
		repo,
		catalog,
		media,
		storage,
	)

	return repo, catalog, media, storage, executor
}

var _ CatalogImportExecutionRepository = (*catalogImportExecutorTestRepository)(nil)

// catalogImportCoordinatorCatalog wraps the existing catalog fake so
// coordinator tests can allocate a distinct release ID per release and inject
// failures at deterministic release calls.
type catalogImportCoordinatorCatalog struct {
	base *catalogImportExecutorTestCatalog

	createCalls   int
	failCreateAt  int
	failCreateErr error

	rollbackCalls []struct {
		ActorUserID int
		ArtistID    int
		ReleaseID   int
	}

	rollbackErr error
}

func (c *catalogImportCoordinatorCatalog) CreateRelease(
	ctx context.Context,
	actorUserID int,
	input AdminCreateReleaseInput,
) (AdminCatalogReleaseResult, error) {
	c.createCalls++

	if c.failCreateAt > 0 &&
		c.createCalls == c.failCreateAt {
		if c.failCreateErr != nil {
			return AdminCatalogReleaseResult{},
				c.failCreateErr
		}

		return AdminCatalogReleaseResult{},
			errors.New("configured release creation failure")
	}

	result, err := c.base.CreateRelease(
		ctx,
		actorUserID,
		input,
	)
	if err != nil {
		return AdminCatalogReleaseResult{}, err
	}

	result.Release.ID = 800 + c.createCalls
	result.Release.ArtistID = input.ArtistID
	result.Release.IsPublished = false

	return result, nil
}

func (c *catalogImportCoordinatorCatalog) UpdateReleaseArtwork(
	ctx context.Context,
	actorUserID int,
	input AdminUpdateReleaseArtworkInput,
) (AdminCatalogArtworkResult, error) {
	return c.base.UpdateReleaseArtwork(
		ctx,
		actorUserID,
		input,
	)
}

func (c *catalogImportCoordinatorCatalog) CreateTrack(
	ctx context.Context,
	actorUserID int,
	input AdminCreateTrackInput,
) (models.Music, error) {
	return c.base.CreateTrack(
		ctx,
		actorUserID,
		input,
	)
}

func (c *catalogImportCoordinatorCatalog) RollbackDraftRelease(
	ctx context.Context,
	actorUserID int,
	artistID int,
	releaseID int,
) (repository.CatalogReleaseRollbackAssets, error) {
	c.rollbackCalls = append(
		c.rollbackCalls,
		struct {
			ActorUserID int
			ArtistID    int
			ReleaseID   int
		}{
			ActorUserID: actorUserID,
			ArtistID:    artistID,
			ReleaseID:   releaseID,
		},
	)

	if c.rollbackErr != nil {
		return repository.CatalogReleaseRollbackAssets{},
			c.rollbackErr
	}

	// Mirror the production rollback contract: after the database
	// rollback commits, return the remote media identifiers that were
	// attached to the rolled-back release so the executor can perform
	// compensating provider cleanup.
	//
	// Release 801 is release A in the coordinator fixture. Its artwork
	// has already been uploaded and persisted before audio validation.
	// The disguised WAV is rejected before UploadAudio, so there is no
	// audio asset to return for that release.
	if releaseID == 801 {
		return repository.CatalogReleaseRollbackAssets{
			CoverImagePublicID: "coordinator-artwork",
		}, nil
	}

	return repository.CatalogReleaseRollbackAssets{},
		nil
}

func newCatalogImportCoordinatorExecutor(
	t *testing.T,
) (
	*catalogImportExecutorTestRepository,
	*catalogImportCoordinatorCatalog,
	*catalogImportExecutorTestMedia,
	*AdminCatalogImportExecutor,
) {
	t.Helper()

	repo, baseCatalog, media, storage, _ :=
		newCatalogImportCoordinatorFixture(t)

	catalog := &catalogImportCoordinatorCatalog{
		base: baseCatalog,
	}

	executor := NewAdminCatalogImportExecutor(
		repo,
		catalog,
		media,
		storage,
	)

	return repo, catalog, media, executor
}

func TestAdminCatalogImportStageThenExecuteEndToEnd(
	t *testing.T,
) {
	packageBytes :=
		buildCatalogImportCoordinatorZIP(t)

	// Staging and execution deliberately use their own narrow
	// repository boundaries. The persisted READY state produced by
	// staging is transferred into the execution repository exactly
	// as a real database would expose it to the next service call.
	stagingRepo :=
		&fakeAdminCatalogImportRepository{
			getResult: models.CatalogImport{
				ID:              700,
				ArtistID:        77,
				CreatedByUserID: 91,
				Status:          models.CatalogImportStatusCreated,
			},

			saveResult: models.CatalogImport{
				ID:              700,
				ArtistID:        77,
				CreatedByUserID: 91,
				Status:          models.CatalogImportStatusReady,
			},
		}

	storage := &fakePrivateObjectStorage{}

	stagingService :=
		NewAdminCatalogService(
			stagingRepo,
		)

	staged, err :=
		stagingService.StageCatalogPackage(
			context.Background(),
			91,
			StageCatalogPackageInput{
				ImportID: 700,

				Reader: bytes.NewReader(
					packageBytes,
				),

				SizeBytes: int64(
					len(packageBytes),
				),
			},
			storage,
		)
	if err != nil {
		t.Fatalf(
			"StageCatalogPackage() error = %v",
			err,
		)
	}

	if !staged.Preflight.Valid {
		t.Fatalf(
			"staged package preflight invalid: %#v",
			staged.Preflight.Issues,
		)
	}

	if !storage.putCalled {
		t.Fatal(
			"expected package to be written to private storage",
		)
	}

	if !bytes.Equal(
		storage.putBody,
		packageBytes,
	) {
		t.Fatal(
			"private storage bytes differ from submitted package",
		)
	}

	if stagingRepo.saveInput.Status !=
		models.CatalogImportStatusReady {
		t.Fatalf(
			"persisted staging status = %s, want READY",
			stagingRepo.saveInput.Status,
		)
	}

	if stagingRepo.saveInput.PackageObjectKey == nil ||
		stagingRepo.saveInput.PackageSHA256 == nil ||
		stagingRepo.saveInput.PackageSizeBytes == nil ||
		stagingRepo.saveInput.PackageStagedAt == nil {
		t.Fatal(
			"staging did not persist complete package metadata",
		)
	}

	// Build the execution-side state from what staging actually
	// persisted. This models the database boundary without making
	// either test fake implement unrelated interfaces.
	executionRepo, catalog, media, _, _ :=
		newCatalogImportCoordinatorFixture(t)

	readyImport := stagingRepo.saveResult

	readyImport.ID = 700
	readyImport.ArtistID = 77
	readyImport.CreatedByUserID = 91
	readyImport.Status =
		models.CatalogImportStatusReady

	readyImport.PackageObjectKey =
		stagingRepo.saveInput.PackageObjectKey

	readyImport.PackageSHA256 =
		stagingRepo.saveInput.PackageSHA256

	readyImport.PackageSizeBytes =
		stagingRepo.saveInput.PackageSizeBytes

	readyImport.PackageStagedAt =
		stagingRepo.saveInput.PackageStagedAt

	readyImport.TotalReleases =
		stagingRepo.saveInput.TotalReleases

	readyImport.TotalTracks =
		stagingRepo.saveInput.TotalTracks

	readyImport.ImportedReleases = 0
	readyImport.ImportedTracks = 0
	readyImport.FailedItems = 0

	executionRepo.importResult =
		readyImport

	executionRepo.items = make(
		[]models.CatalogImportItem,
		0,
		len(stagingRepo.saveInput.Items),
	)

	for index, persisted := range stagingRepo.saveInput.Items {
		executionRepo.items =
			append(
				executionRepo.items,
				models.CatalogImportItem{
					ID: int64(
						701 + index,
					),

					ImportID: 700,

					ManifestReleaseKey: persisted.ManifestReleaseKey,

					ReleaseTitle: persisted.ReleaseTitle,

					ReleaseType: persisted.ReleaseType,

					ManifestRow: persisted.ManifestRow,

					Status: persisted.Status,

					ExpectedTrackCount: persisted.ExpectedTrackCount,

					ValidationIssues: persisted.ValidationIssues,

					ErrorMessage: persisted.ErrorMessage,
				},
			)
	}

	if len(executionRepo.items) != 2 {
		t.Fatalf(
			"persisted execution items = %d, want 2",
			len(executionRepo.items),
		)
	}

	executor :=
		NewAdminCatalogImportExecutor(
			executionRepo,
			catalog,
			media,
			storage,
		)

	result, err :=
		executor.ExecuteCatalogImport(
			context.Background(),
			ExecuteCatalogImportInput{
				ImportID:    700,
				ActorUserID: 91,
			},
		)
	if err != nil {
		t.Fatalf(
			"ExecuteCatalogImport() error = %v",
			err,
		)
	}

	if !storage.openCalled {
		t.Fatal(
			"execution did not reopen the staged private package",
		)
	}

	if result.Status !=
		models.CatalogImportStatusCompleted {
		t.Fatalf(
			"final status = %s, want COMPLETED",
			result.Status,
		)
	}

	if result.ImportedReleases != 2 ||
		result.ImportedTracks != 2 ||
		result.FailedItems != 0 {
		t.Fatalf(
			"final counters = releases:%d tracks:%d failed:%d, want 2/2/0",
			result.ImportedReleases,
			result.ImportedTracks,
			result.FailedItems,
		)
	}

	if len(catalog.createReleaseCalls) != 2 {
		t.Fatalf(
			"release creation inputs = %d, want 2",
			len(catalog.createReleaseCalls),
		)
	}

	// AdminCreateReleaseInput intentionally has no publication field.
	// Bulk execution can create catalog releases, but publication is
	// outside the executor's catalog-service contract.

	if len(executionRepo.completeCalls) != 2 {
		t.Fatalf(
			"completed items = %d, want 2",
			len(executionRepo.completeCalls),
		)
	}

	if len(executionRepo.failCalls) != 0 {
		t.Fatalf(
			"failed item calls = %d, want 0",
			len(executionRepo.failCalls),
		)
	}

	if len(executionRepo.finishCalls) != 1 {
		t.Fatalf(
			"finish calls = %d, want 1",
			len(executionRepo.finishCalls),
		)
	}

	for _, item := range executionRepo.items {
		if item.Status !=
			models.CatalogImportItemStatusImported {
			t.Fatalf(
				"item %d status = %s, want IMPORTED",
				item.ID,
				item.Status,
			)
		}

		if item.ReleaseID == nil ||
			*item.ReleaseID <= 0 {
			t.Fatalf(
				"item %d has no imported release id",
				item.ID,
			)
		}
	}
}

func TestAdminCatalogImportExecutorExecuteAllReleasesSuccess(
	t *testing.T,
) {
	repo, catalog, _, executor :=
		newCatalogImportCoordinatorExecutor(t)

	result, err := executor.ExecuteCatalogImport(
		context.Background(),
		ExecuteCatalogImportInput{
			ImportID:    700,
			ActorUserID: 91,
		},
	)
	if err != nil {
		t.Fatalf(
			"ExecuteCatalogImport() error = %v",
			err,
		)
	}

	if result.Status !=
		models.CatalogImportStatusCompleted {
		t.Fatalf(
			"status = %s, want COMPLETED",
			result.Status,
		)
	}

	if result.ImportedReleases != 2 {
		t.Fatalf(
			"imported releases = %d, want 2",
			result.ImportedReleases,
		)
	}

	if result.ImportedTracks != 2 {
		t.Fatalf(
			"imported tracks = %d, want 2",
			result.ImportedTracks,
		)
	}

	if result.FailedItems != 0 {
		t.Fatalf(
			"failed items = %d, want 0",
			result.FailedItems,
		)
	}

	if len(repo.beginCalls) != 1 ||
		len(repo.beginItemCalls) != 2 ||
		len(repo.completeCalls) != 2 ||
		len(repo.failCalls) != 0 ||
		len(repo.finishCalls) != 1 {
		t.Fatalf(
			"unexpected execution calls: begin=%d beginItem=%d complete=%d fail=%d finish=%d",
			len(repo.beginCalls),
			len(repo.beginItemCalls),
			len(repo.completeCalls),
			len(repo.failCalls),
			len(repo.finishCalls),
		)
	}

	if catalog.createCalls != 2 {
		t.Fatalf(
			"release create calls = %d, want 2",
			catalog.createCalls,
		)
	}

	if len(catalog.rollbackCalls) != 0 {
		t.Fatalf(
			"rollback calls = %d, want 0",
			len(catalog.rollbackCalls),
		)
	}

	for _, item := range repo.items {
		if item.Status !=
			models.CatalogImportItemStatusImported {
			t.Fatalf(
				"item %d status = %s, want IMPORTED",
				item.ID,
				item.Status,
			)
		}

		if item.ReleaseID == nil {
			t.Fatalf(
				"item %d missing release id",
				item.ID,
			)
		}
	}
}

func TestAdminCatalogImportExecutorInvalidAudioCompensatesAndContinues(
	t *testing.T,
) {
	packageBytes :=
		buildCatalogImportCoordinatorZIPWithAudioA(
			t,
			[]byte(
				"this is not actually a WAV audio master",
			),
		)

	repo, baseCatalog, media, storage, _ :=
		newCatalogImportCoordinatorFixtureWithPackage(
			t,
			packageBytes,
		)

	catalog := &catalogImportCoordinatorCatalog{
		base: baseCatalog,
	}

	executor := NewAdminCatalogImportExecutor(
		repo,
		catalog,
		media,
		storage,
	)

	result, err := executor.ExecuteCatalogImport(
		context.Background(),
		ExecuteCatalogImportInput{
			ImportID:    700,
			ActorUserID: 91,
		},
	)
	if err != nil {
		t.Fatalf(
			"ExecuteCatalogImport() error = %v",
			err,
		)
	}

	if result.Status !=
		models.CatalogImportStatusFailed {
		t.Fatalf(
			"status = %s, want FAILED",
			result.Status,
		)
	}

	if result.ImportedReleases != 1 ||
		result.ImportedTracks != 1 ||
		result.FailedItems != 1 {
		t.Fatalf(
			"counters = releases:%d tracks:%d failed:%d, want 1/1/1",
			result.ImportedReleases,
			result.ImportedTracks,
			result.FailedItems,
		)
	}

	if len(repo.failCalls) != 1 {
		t.Fatalf(
			"fail calls = %d, want 1",
			len(repo.failCalls),
		)
	}

	if repo.failCalls[0].ItemID != 701 {
		t.Fatalf(
			"failed item = %d, want 701",
			repo.failCalls[0].ItemID,
		)
	}

	if repo.failCalls[0].ErrorMessage == "" {
		t.Fatal(
			"failed item must persist an error message",
		)
	}

	if len(repo.completeCalls) != 1 {
		t.Fatalf(
			"complete calls = %d, want 1",
			len(repo.completeCalls),
		)
	}

	if repo.completeCalls[0].ItemID != 702 {
		t.Fatalf(
			"completed item = %d, want 702",
			repo.completeCalls[0].ItemID,
		)
	}

	if len(catalog.rollbackCalls) != 1 {
		t.Fatalf(
			"rollback calls = %d, want 1",
			len(catalog.rollbackCalls),
		)
	}

	if catalog.rollbackCalls[0].ReleaseID != 801 {
		t.Fatalf(
			"rolled back release = %d, want 801",
			catalog.rollbackCalls[0].ReleaseID,
		)
	}

	if catalog.createCalls != 2 {
		t.Fatalf(
			"release creation calls = %d, want 2",
			catalog.createCalls,
		)
	}

	// Release A artwork is uploaded before its audio is validated.
	// Release B artwork is then uploaded during successful continuation.
	if media.imageCalls != 2 {
		t.Fatalf(
			"image upload calls = %d, want 2",
			media.imageCalls,
		)
	}

	// Invalid release-A audio must be rejected before UploadAudio.
	// Therefore the only provider audio upload belongs to release B.
	if media.audioCalls != 1 {
		t.Fatalf(
			"audio upload calls = %d, want 1",
			media.audioCalls,
		)
	}

	if len(baseCatalog.createTrackCalls) != 1 {
		t.Fatalf(
			"track creation calls = %d, want 1",
			len(baseCatalog.createTrackCalls),
		)
	}

	if len(repo.finishCalls) != 1 {
		t.Fatalf(
			"finish calls = %d, want 1",
			len(repo.finishCalls),
		)
	}

	if repo.finishCalls[0].ErrorSummary == nil {
		t.Fatal(
			"failed import must have an error summary",
		)
	}

	if repo.items[0].Status !=
		models.CatalogImportItemStatusFailed {
		t.Fatalf(
			"item 701 status = %s, want FAILED",
			repo.items[0].Status,
		)
	}

	if repo.items[0].ReleaseID != nil {
		t.Fatal(
			"failed item must not retain a release id",
		)
	}

	if repo.items[1].Status !=
		models.CatalogImportItemStatusImported {
		t.Fatalf(
			"item 702 status = %s, want IMPORTED",
			repo.items[1].Status,
		)
	}

	if repo.items[1].ReleaseID == nil {
		t.Fatal(
			"successful second item must retain its release id",
		)
	}

	// The failed release uploaded artwork before audio validation.
	// Compensation must therefore clean that remote artwork.
	foundArtworkCleanup := false

	for _, call := range media.deleteCalls {
		if call.PublicID == "coordinator-artwork" &&
			call.ResourceType == "image" {
			foundArtworkCleanup = true
			break
		}
	}

	if !foundArtworkCleanup {
		t.Fatalf(
			"expected failed release artwork cleanup, got %#v",
			media.deleteCalls,
		)
	}
}

func TestAdminCatalogImportExecutorCleanReleaseFailureContinues(
	t *testing.T,
) {
	repo, catalog, _, executor :=
		newCatalogImportCoordinatorExecutor(t)

	catalog.failCreateAt = 1
	catalog.failCreateErr =
		errors.New("release A rejected")

	result, err := executor.ExecuteCatalogImport(
		context.Background(),
		ExecuteCatalogImportInput{
			ImportID:    700,
			ActorUserID: 91,
		},
	)
	if err != nil {
		t.Fatalf(
			"ExecuteCatalogImport() error = %v",
			err,
		)
	}

	if result.Status !=
		models.CatalogImportStatusFailed {
		t.Fatalf(
			"status = %s, want FAILED",
			result.Status,
		)
	}

	if result.ImportedReleases != 1 ||
		result.ImportedTracks != 1 ||
		result.FailedItems != 1 {
		t.Fatalf(
			"counters = releases:%d tracks:%d failed:%d, want 1/1/1",
			result.ImportedReleases,
			result.ImportedTracks,
			result.FailedItems,
		)
	}

	if len(repo.failCalls) != 1 {
		t.Fatalf(
			"fail calls = %d, want 1",
			len(repo.failCalls),
		)
	}

	if repo.failCalls[0].ItemID != 701 {
		t.Fatalf(
			"failed item = %d, want 701",
			repo.failCalls[0].ItemID,
		)
	}

	if len(repo.completeCalls) != 1 ||
		repo.completeCalls[0].ItemID != 702 {
		t.Fatalf(
			"second release was not completed after first release failure",
		)
	}

	if len(repo.finishCalls) != 1 {
		t.Fatalf(
			"finish calls = %d, want 1",
			len(repo.finishCalls),
		)
	}

	if repo.finishCalls[0].ErrorSummary == nil {
		t.Fatal(
			"expected failure summary",
		)
	}
}

func TestAdminCatalogImportExecutorMappingMismatchDoesNotClaimImport(
	t *testing.T,
) {
	repo, _, _, executor :=
		newCatalogImportCoordinatorExecutor(t)

	repo.items[1].ExpectedTrackCount = 2

	_, err := executor.ExecuteCatalogImport(
		context.Background(),
		ExecuteCatalogImportInput{
			ImportID:    700,
			ActorUserID: 91,
		},
	)
	if !errors.Is(
		err,
		ErrCatalogImportExecutionInvariant,
	) {
		t.Fatalf(
			"error = %v, want execution invariant",
			err,
		)
	}

	if len(repo.beginCalls) != 0 {
		t.Fatalf(
			"BeginCatalogImportExecution calls = %d, want 0",
			len(repo.beginCalls),
		)
	}
}

func TestAdminCatalogImportExecutorPackageIntegrityFailureDoesNotClaimImport(
	t *testing.T,
) {
	repo, baseCatalog, media, storage, _ :=
		newCatalogImportCoordinatorFixture(t)

	badHash := strings.Repeat("0", 64)

	repo.importResult.PackageSHA256 =
		&badHash

	executor := NewAdminCatalogImportExecutor(
		repo,
		baseCatalog,
		media,
		storage,
	)

	_, err := executor.ExecuteCatalogImport(
		context.Background(),
		ExecuteCatalogImportInput{
			ImportID:    700,
			ActorUserID: 91,
		},
	)
	if !errors.Is(
		err,
		ErrAdminCatalogImportPackageIntegrity,
	) {
		t.Fatalf(
			"error = %v, want package integrity error",
			err,
		)
	}

	if len(repo.beginCalls) != 0 {
		t.Fatalf(
			"BeginCatalogImportExecution calls = %d, want 0",
			len(repo.beginCalls),
		)
	}
}

func TestAdminCatalogImportExecutorBeginExecutionFailureDoesNoItemWork(
	t *testing.T,
) {
	repo, catalog, _, executor :=
		newCatalogImportCoordinatorExecutor(t)

	repo.beginErr =
		repository.ErrCatalogImportStateConflict

	_, err := executor.ExecuteCatalogImport(
		context.Background(),
		ExecuteCatalogImportInput{
			ImportID:    700,
			ActorUserID: 91,
		},
	)
	if !errors.Is(
		err,
		repository.ErrCatalogImportStateConflict,
	) {
		t.Fatalf(
			"error = %v, want state conflict",
			err,
		)
	}

	if len(repo.beginItemCalls) != 0 ||
		catalog.createCalls != 0 {
		t.Fatalf(
			"item work occurred after begin execution failure",
		)
	}
}

func TestAdminCatalogImportExecutorBeginItemFailureAborts(
	t *testing.T,
) {
	repo, catalog, _, executor :=
		newCatalogImportCoordinatorExecutor(t)

	repo.beginItemErrAt = 1
	repo.beginItemErr =
		errors.New("begin item unavailable")

	_, err := executor.ExecuteCatalogImport(
		context.Background(),
		ExecuteCatalogImportInput{
			ImportID:    700,
			ActorUserID: 91,
		},
	)
	if err == nil {
		t.Fatal(
			"expected begin item error",
		)
	}

	if catalog.createCalls != 0 {
		t.Fatalf(
			"release creation calls = %d, want 0",
			catalog.createCalls,
		)
	}

	if len(repo.finishCalls) != 0 {
		t.Fatalf(
			"finish calls = %d, want 0",
			len(repo.finishCalls),
		)
	}
}

func TestAdminCatalogImportExecutorCompleteFailureCompensatesAndAborts(
	t *testing.T,
) {
	repo, catalog, _, executor :=
		newCatalogImportCoordinatorExecutor(t)

	repo.completeErrAt = 1
	repo.completeErr =
		errors.New("complete persistence unavailable")

	_, err := executor.ExecuteCatalogImport(
		context.Background(),
		ExecuteCatalogImportInput{
			ImportID:    700,
			ActorUserID: 91,
		},
	)
	if err == nil {
		t.Fatal(
			"expected completion persistence error",
		)
	}

	if !isCatalogImportFatal(err) {
		t.Fatalf(
			"error = %v, want fatal execution error",
			err,
		)
	}

	if len(catalog.rollbackCalls) != 1 {
		t.Fatalf(
			"rollback calls = %d, want 1",
			len(catalog.rollbackCalls),
		)
	}

	if catalog.rollbackCalls[0].ReleaseID != 801 {
		t.Fatalf(
			"rolled back release = %d, want 801",
			catalog.rollbackCalls[0].ReleaseID,
		)
	}

	if catalog.createCalls != 1 {
		t.Fatalf(
			"release creation calls = %d, want 1",
			catalog.createCalls,
		)
	}

	if len(repo.beginItemCalls) != 1 {
		t.Fatalf(
			"begin item calls = %d, want 1",
			len(repo.beginItemCalls),
		)
	}

	if len(repo.finishCalls) != 0 {
		t.Fatalf(
			"finish calls = %d, want 0",
			len(repo.finishCalls),
		)
	}
}

func TestAdminCatalogImportExecutorFailItemPersistenceFailureAborts(
	t *testing.T,
) {
	repo, catalog, _, executor :=
		newCatalogImportCoordinatorExecutor(t)

	catalog.failCreateAt = 1
	catalog.failCreateErr =
		errors.New("release rejected")

	repo.failErrAt = 1
	repo.failErr =
		errors.New("failed item persistence unavailable")

	_, err := executor.ExecuteCatalogImport(
		context.Background(),
		ExecuteCatalogImportInput{
			ImportID:    700,
			ActorUserID: 91,
		},
	)
	if err == nil {
		t.Fatal(
			"expected failed-item persistence error",
		)
	}

	if catalog.createCalls != 1 {
		t.Fatalf(
			"release create calls = %d, want 1",
			catalog.createCalls,
		)
	}

	if len(repo.beginItemCalls) != 1 {
		t.Fatalf(
			"begin item calls = %d, want 1",
			len(repo.beginItemCalls),
		)
	}

	if len(repo.finishCalls) != 0 {
		t.Fatalf(
			"finish calls = %d, want 0",
			len(repo.finishCalls),
		)
	}
}

func TestAdminCatalogImportExecutorRollbackFailureAbortsBeforeNextItem(
	t *testing.T,
) {
	repo, catalog, media, executor :=
		newCatalogImportCoordinatorExecutor(t)

	media.imageErr =
		errors.New("artwork upload failed")

	catalog.rollbackErr =
		errors.New("database rollback failed")

	_, err := executor.ExecuteCatalogImport(
		context.Background(),
		ExecuteCatalogImportInput{
			ImportID:    700,
			ActorUserID: 91,
		},
	)
	if err == nil {
		t.Fatal(
			"expected fatal compensation error",
		)
	}

	if !isCatalogImportFatal(err) {
		t.Fatalf(
			"error = %v, want fatal execution error",
			err,
		)
	}

	if len(catalog.rollbackCalls) != 1 {
		t.Fatalf(
			"rollback calls = %d, want 1",
			len(catalog.rollbackCalls),
		)
	}

	if catalog.createCalls != 1 {
		t.Fatalf(
			"release creation calls = %d, want 1",
			catalog.createCalls,
		)
	}

	if len(repo.beginItemCalls) != 1 {
		t.Fatalf(
			"begin item calls = %d, want 1",
			len(repo.beginItemCalls),
		)
	}

	if len(repo.finishCalls) != 0 {
		t.Fatalf(
			"finish calls = %d, want 0",
			len(repo.finishCalls),
		)
	}
}

func TestAdminCatalogImportExecutorFinishFailureIsSurfaced(
	t *testing.T,
) {
	repo, _, _, executor :=
		newCatalogImportCoordinatorExecutor(t)

	repo.finishErr =
		errors.New("finish persistence unavailable")

	_, err := executor.ExecuteCatalogImport(
		context.Background(),
		ExecuteCatalogImportInput{
			ImportID:    700,
			ActorUserID: 91,
		},
	)
	if err == nil {
		t.Fatal(
			"expected finish persistence error",
		)
	}

	if !strings.Contains(
		err.Error(),
		"finish persistence unavailable",
	) {
		t.Fatalf(
			"error = %v, want finish persistence failure",
			err,
		)
	}

	if len(repo.completeCalls) != 2 {
		t.Fatalf(
			"complete calls = %d, want 2",
			len(repo.completeCalls),
		)
	}

	if len(repo.finishCalls) != 1 {
		t.Fatalf(
			"finish calls = %d, want 1",
			len(repo.finishCalls),
		)
	}
}

var _ CatalogImportCatalogService = (*catalogImportCoordinatorCatalog)(nil)
