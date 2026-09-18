package services

import (
	"context"
	"errors"
	"testing"

	"music-api/internal/models"
)

// fakeLyricsRepo is an in-memory implementation of
// LyricsRepo used by the lyrics service tests.
type fakeLyricsRepo struct {
	upsertedType     models.LyricsType
	upsertedLanguage string
	upsertedPlain    string
	upsertedLines    []models.LyricLine
	upsertArtistID   int
}

func (f *fakeLyricsRepo) GetByMusicID(
	ctx context.Context,
	musicID int,
) (models.TrackLyrics, error) {
	return models.TrackLyrics{}, nil
}

func (f *fakeLyricsRepo) UpsertOwned(
	ctx context.Context,
	musicID int,
	artistID int,
	lyricsType models.LyricsType,
	languageCode string,
	plainLyrics string,
	syncedLines []models.LyricLine,
) (models.TrackLyrics, error) {
	f.upsertArtistID = artistID
	f.upsertedType = lyricsType
	f.upsertedLanguage = languageCode
	f.upsertedPlain = plainLyrics
	f.upsertedLines = syncedLines

	return models.TrackLyrics{
		MusicID:      musicID,
		LyricsType:   lyricsType,
		LanguageCode: languageCode,
		Status:       models.LyricsStatusDraft,
		Source:       models.LyricsSourceArtist,
		PlainLyrics:  plainLyrics,
		SyncedLines:  syncedLines,
	}, nil
}

func (f *fakeLyricsRepo) DeleteOwned(
	ctx context.Context,
	musicID int,
	artistID int,
) error {
	return nil
}

func TestUpsertLyricsAcceptsMergedRange(
	t *testing.T,
) {
	repo := &fakeLyricsRepo{}

	service := NewLyricsService(
		repo,
	)

	lyrics, err := service.UpsertLyrics(
		context.Background(),
		7,
		3,
		UpsertLyricsInput{
			SyncedLines: []models.LyricLine{
				{
					TimeMS: 10000,
					EndMS:  25000,
					Text:   "Hello from the other side",
				},
				{
					TimeMS: 30000,
					Text:   "Next line",
				},
			},
		},
	)

	if err != nil {
		t.Fatalf(
			"expected merged range to be accepted, got %v",
			err,
		)
	}

	if len(lyrics.SyncedLines) != 2 {
		t.Fatalf(
			"expected 2 synced lines, got %d",
			len(lyrics.SyncedLines),
		)
	}

	merged := lyrics.SyncedLines[0]

	if merged.TimeMS != 10000 ||
		merged.EndMS != 25000 {
		t.Fatalf(
			"expected merged range 10000..25000, got %d..%d",
			merged.TimeMS,
			merged.EndMS,
		)
	}

	if merged.Text !=
		"Hello from the other side" {
		t.Fatalf(
			"expected merged text to survive, got %q",
			merged.Text,
		)
	}
}

func TestUpsertLyricsRejectsEndBeforeStart(
	t *testing.T,
) {
	service := NewLyricsService(
		&fakeLyricsRepo{},
	)

	_, err := service.UpsertLyrics(
		context.Background(),
		7,
		3,
		UpsertLyricsInput{
			SyncedLines: []models.LyricLine{
				{
					TimeMS: 10000,
					EndMS:  9000,
					Text:   "invalid",
				},
			},
		},
	)

	if !errors.Is(
		err,
		ErrInvalidLyricRange,
	) {
		t.Fatalf(
			"expected ErrInvalidLyricRange, got %v",
			err,
		)
	}
}

func TestUpsertLyricsRejectsOverlappingRanges(
	t *testing.T,
) {
	service := NewLyricsService(
		&fakeLyricsRepo{},
	)

	_, err := service.UpsertLyrics(
		context.Background(),
		7,
		3,
		UpsertLyricsInput{
			SyncedLines: []models.LyricLine{
				{
					TimeMS: 10000,
					EndMS:  20000,
					Text:   "first",
				},
				{
					TimeMS: 15000,
					Text:   "overlaps",
				},
			},
		},
	)

	if !errors.Is(
		err,
		ErrOverlappingLyricRanges,
	) {
		t.Fatalf(
			"expected ErrOverlappingLyricRanges, got %v",
			err,
		)
	}
}

func TestUpsertLyricsAcceptsContiguousRanges(
	t *testing.T,
) {
	repo := &fakeLyricsRepo{}

	service := NewLyricsService(
		repo,
	)

	_, err := service.UpsertLyrics(
		context.Background(),
		7,
		3,
		UpsertLyricsInput{
			SyncedLines: []models.LyricLine{
				{
					TimeMS: 10000,
					EndMS:  15000,
					Text:   "first",
				},
				{
					TimeMS: 15000,
					EndMS:  20000,
					Text:   "second",
				},
			},
		},
	)

	if err != nil {
		t.Fatalf(
			"expected contiguous ranges to be accepted, got %v",
			err,
		)
	}

	if repo.upsertedLines[0].EndMS != 15000 {
		t.Fatalf(
			"expected explicit end to persist, got %d",
			repo.upsertedLines[0].EndMS,
		)
	}
}

func TestUpsertLyricsRejectsNegativeEnd(
	t *testing.T,
) {
	service := NewLyricsService(
		&fakeLyricsRepo{},
	)

	_, err := service.UpsertLyrics(
		context.Background(),
		7,
		3,
		UpsertLyricsInput{
			SyncedLines: []models.LyricLine{
				{
					TimeMS: 10000,
					EndMS:  -1,
					Text:   "negative",
				},
			},
		},
	)

	if !errors.Is(
		err,
		ErrInvalidLyricTimestamp,
	) {
		t.Fatalf(
			"expected ErrInvalidLyricTimestamp, got %v",
			err,
		)
	}
}

func TestProfessionalLyricsPlainMetadata(
	t *testing.T,
) {
	repo := &fakeLyricsRepo{}
	service := NewLyricsService(repo)

	lyrics, err := service.UpsertLyrics(
		context.Background(),
		7,
		3,
		UpsertLyricsInput{
			LyricsType:   models.LyricsTypePlain,
			LanguageCode: "EN",
			PlainLyrics:  "  This is a plain lyric.  ",
		},
	)
	if err != nil {
		t.Fatalf(
			"expected PLAIN lyrics to succeed, got %v",
			err,
		)
	}

	if lyrics.LyricsType != models.LyricsTypePlain {
		t.Fatalf(
			"expected PLAIN, got %q",
			lyrics.LyricsType,
		)
	}

	if repo.upsertedLanguage != "en" {
		t.Fatalf(
			"expected normalized language en, got %q",
			repo.upsertedLanguage,
		)
	}

	if repo.upsertedPlain != "This is a plain lyric." {
		t.Fatalf(
			"expected trimmed plain lyrics, got %q",
			repo.upsertedPlain,
		)
	}

	if len(repo.upsertedLines) != 0 {
		t.Fatalf(
			"expected PLAIN lyrics to contain no synced lines, got %d",
			len(repo.upsertedLines),
		)
	}
}

func TestProfessionalLyricsSyncedDerivesPlainLyrics(
	t *testing.T,
) {
	repo := &fakeLyricsRepo{}
	service := NewLyricsService(repo)

	lyrics, err := service.UpsertLyrics(
		context.Background(),
		7,
		3,
		UpsertLyricsInput{
			LyricsType:   models.LyricsTypeSynced,
			LanguageCode: "tiv",
			SyncedLines: []models.LyricLine{
				{
					TimeMS: 1000,
					Text:   "First line",
				},
				{
					TimeMS: 5000,
					Text:   "Second line",
				},
			},
		},
	)
	if err != nil {
		t.Fatalf(
			"expected SYNCED lyrics to succeed, got %v",
			err,
		)
	}

	if lyrics.LyricsType != models.LyricsTypeSynced {
		t.Fatalf(
			"expected SYNCED, got %q",
			lyrics.LyricsType,
		)
	}

	expected := "First line\nSecond line"

	if repo.upsertedPlain != expected {
		t.Fatalf(
			"expected derived plain lyrics %q, got %q",
			expected,
			repo.upsertedPlain,
		)
	}

	if len(repo.upsertedLines) != 2 {
		t.Fatalf(
			"expected 2 synced lines, got %d",
			len(repo.upsertedLines),
		)
	}
}

func TestProfessionalLyricsInstrumentalAllowsEmptyContent(
	t *testing.T,
) {
	repo := &fakeLyricsRepo{}
	service := NewLyricsService(repo)

	lyrics, err := service.UpsertLyrics(
		context.Background(),
		7,
		3,
		UpsertLyricsInput{
			LyricsType:   models.LyricsTypeInstrumental,
			LanguageCode: "und",
		},
	)
	if err != nil {
		t.Fatalf(
			"expected INSTRUMENTAL to allow empty lyrics, got %v",
			err,
		)
	}

	if lyrics.LyricsType != models.LyricsTypeInstrumental {
		t.Fatalf(
			"expected INSTRUMENTAL, got %q",
			lyrics.LyricsType,
		)
	}

	if repo.upsertedPlain != "" {
		t.Fatalf(
			"expected instrumental plain lyrics to be empty, got %q",
			repo.upsertedPlain,
		)
	}

	if len(repo.upsertedLines) != 0 {
		t.Fatalf(
			"expected instrumental synced lines to be empty, got %d",
			len(repo.upsertedLines),
		)
	}
}

func TestProfessionalLyricsInstrumentalRejectsLyricContent(
	t *testing.T,
) {
	service := NewLyricsService(
		&fakeLyricsRepo{},
	)

	_, err := service.UpsertLyrics(
		context.Background(),
		7,
		3,
		UpsertLyricsInput{
			LyricsType:  models.LyricsTypeInstrumental,
			PlainLyrics: "This should not exist.",
		},
	)

	if !errors.Is(
		err,
		ErrInstrumentalHasLyrics,
	) {
		t.Fatalf(
			"expected ErrInstrumentalHasLyrics, got %v",
			err,
		)
	}
}

func TestProfessionalLyricsPlainRequiresText(
	t *testing.T,
) {
	service := NewLyricsService(
		&fakeLyricsRepo{},
	)

	_, err := service.UpsertLyrics(
		context.Background(),
		7,
		3,
		UpsertLyricsInput{
			LyricsType: models.LyricsTypePlain,
		},
	)

	if !errors.Is(
		err,
		ErrPlainLyricsRequired,
	) {
		t.Fatalf(
			"expected ErrPlainLyricsRequired, got %v",
			err,
		)
	}
}

func TestProfessionalLyricsSyncedRequiresLines(
	t *testing.T,
) {
	service := NewLyricsService(
		&fakeLyricsRepo{},
	)

	_, err := service.UpsertLyrics(
		context.Background(),
		7,
		3,
		UpsertLyricsInput{
			LyricsType:  models.LyricsTypeSynced,
			PlainLyrics: "Plain text alone is not synchronized.",
		},
	)

	if !errors.Is(
		err,
		ErrSyncedLyricsRequired,
	) {
		t.Fatalf(
			"expected ErrSyncedLyricsRequired, got %v",
			err,
		)
	}
}

func TestProfessionalLyricsRejectsInvalidType(
	t *testing.T,
) {
	service := NewLyricsService(
		&fakeLyricsRepo{},
	)

	_, err := service.UpsertLyrics(
		context.Background(),
		7,
		3,
		UpsertLyricsInput{
			LyricsType:  models.LyricsType("KARAOKE"),
			PlainLyrics: "Invalid type.",
		},
	)

	if !errors.Is(
		err,
		ErrInvalidLyricsType,
	) {
		t.Fatalf(
			"expected ErrInvalidLyricsType, got %v",
			err,
		)
	}
}

func TestProfessionalLyricsRejectsInvalidLanguage(
	t *testing.T,
) {
	service := NewLyricsService(
		&fakeLyricsRepo{},
	)

	_, err := service.UpsertLyrics(
		context.Background(),
		7,
		3,
		UpsertLyricsInput{
			LyricsType:   models.LyricsTypePlain,
			LanguageCode: "not a language code!",
			PlainLyrics:  "Valid lyrics.",
		},
	)

	if !errors.Is(
		err,
		ErrInvalidLyricsLanguage,
	) {
		t.Fatalf(
			"expected ErrInvalidLyricsLanguage, got %v",
			err,
		)
	}
}

func TestProfessionalLyricsLegacyPlainInference(
	t *testing.T,
) {
	repo := &fakeLyricsRepo{}
	service := NewLyricsService(repo)

	_, err := service.UpsertLyrics(
		context.Background(),
		7,
		3,
		UpsertLyricsInput{
			PlainLyrics: "Legacy client plain lyrics",
		},
	)
	if err != nil {
		t.Fatalf(
			"expected legacy plain request to succeed, got %v",
			err,
		)
	}

	if repo.upsertedType != models.LyricsTypePlain {
		t.Fatalf(
			"expected legacy request to infer PLAIN, got %q",
			repo.upsertedType,
		)
	}

	if repo.upsertedLanguage != "und" {
		t.Fatalf(
			"expected legacy request language und, got %q",
			repo.upsertedLanguage,
		)
	}
}

func TestProfessionalLyricsLegacySyncedInference(
	t *testing.T,
) {
	repo := &fakeLyricsRepo{}
	service := NewLyricsService(repo)

	_, err := service.UpsertLyrics(
		context.Background(),
		7,
		3,
		UpsertLyricsInput{
			SyncedLines: []models.LyricLine{
				{
					TimeMS: 1000,
					Text:   "Legacy synchronized line",
				},
			},
		},
	)
	if err != nil {
		t.Fatalf(
			"expected legacy synced request to succeed, got %v",
			err,
		)
	}

	if repo.upsertedType != models.LyricsTypeSynced {
		t.Fatalf(
			"expected legacy request to infer SYNCED, got %q",
			repo.upsertedType,
		)
	}

	if repo.upsertedLanguage != "und" {
		t.Fatalf(
			"expected legacy request language und, got %q",
			repo.upsertedLanguage,
		)
	}
}
