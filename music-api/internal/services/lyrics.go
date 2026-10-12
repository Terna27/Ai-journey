package services

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"unicode/utf8"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
)

const (
	MaxPlainLyricsCharacters = 100000
	MaxSyncedLyricLines      = 5000
	MaxLyricLineCharacters   = 1000
	MaxLyricsLanguageLength  = 35
)

var (
	ErrLyricsNotFound = errors.New(
		"lyrics not found",
	)

	ErrLyricsRequired = errors.New(
		"lyrics cannot be empty",
	)

	ErrLyricsTooLong = errors.New(
		"plain lyrics are too long",
	)

	ErrTooManyLyricLines = errors.New(
		"too many synchronized lyric lines",
	)

	ErrLyricLineRequired = errors.New(
		"synchronized lyric lines cannot be empty",
	)

	ErrLyricLineTooLong = errors.New(
		"synchronized lyric line is too long",
	)

	ErrInvalidLyricTimestamp = errors.New(
		"lyric timestamps must be zero or greater",
	)

	ErrLyricTimestampsNotIncreasing = errors.New(
		"lyric timestamps must be strictly increasing",
	)

	ErrInvalidLyricRange = errors.New(
		"lyric end time must be later than its start time",
	)

	ErrOverlappingLyricRanges = errors.New(
		"lyric timing ranges must not overlap",
	)

	ErrInvalidLyricsType = errors.New(
		"invalid lyrics type",
	)

	ErrInvalidLyricsLanguage = errors.New(
		"invalid lyrics language code",
	)

	ErrPlainLyricsRequired = errors.New(
		"plain lyrics are required for PLAIN lyrics",
	)

	ErrSyncedLyricsRequired = errors.New(
		"synchronized lines are required for SYNCED lyrics",
	)

	ErrInstrumentalHasLyrics = errors.New(
		"instrumental tracks cannot contain lyrics",
	)
)

var lyricsLanguagePattern = regexp.MustCompile(
	`^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$`,
)

type LyricsRepo interface {
	GetByMusicID(
		ctx context.Context,
		musicID int,
	) (models.TrackLyrics, error)

	UpsertOwned(
		ctx context.Context,
		musicID int,
		artistID int,
		lyricsType models.LyricsType,
		languageCode string,
		plainLyrics string,
		syncedLines []models.LyricLine,
	) (models.TrackLyrics, error)

	DeleteOwned(
		ctx context.Context,
		musicID int,
		artistID int,
	) error
}

type LyricsService struct {
	repo LyricsRepo
}

func NewLyricsService(
	repo LyricsRepo,
) *LyricsService {
	return &LyricsService{
		repo: repo,
	}
}

type UpsertLyricsInput struct {
	LyricsType models.LyricsType

	LanguageCode string

	PlainLyrics string

	SyncedLines []models.LyricLine
}

func (s *LyricsService) GetLyrics(
	ctx context.Context,
	musicID int,
) (models.TrackLyrics, error) {
	lyrics, err :=
		s.repo.GetByMusicID(
			ctx,
			musicID,
		)

	if err != nil {
		if errors.Is(
			err,
			pgx.ErrNoRows,
		) {
			return models.TrackLyrics{},
				ErrLyricsNotFound
		}

		return models.TrackLyrics{}, err
	}

	return lyrics, nil
}

func normalizeLyricsType(
	value models.LyricsType,
	plainLyrics string,
	syncedLines []models.LyricLine,
) (models.LyricsType, error) {
	normalized := models.LyricsType(
		strings.ToUpper(
			strings.TrimSpace(
				string(value),
			),
		),
	)

	// Backward compatibility:
	//
	// Existing frontend clients created before professional
	// metadata do not send lyrics_type. Infer it from the
	// content instead of breaking those clients immediately.
	if normalized == "" {
		if len(syncedLines) > 0 {
			return models.LyricsTypeSynced, nil
		}

		if strings.TrimSpace(plainLyrics) != "" {
			return models.LyricsTypePlain, nil
		}

		return "", ErrLyricsRequired
	}

	switch normalized {
	case models.LyricsTypePlain,
		models.LyricsTypeSynced,
		models.LyricsTypeInstrumental:
		return normalized, nil

	default:
		return "", ErrInvalidLyricsType
	}
}

func normalizeLyricsLanguage(
	value string,
) (string, error) {
	languageCode :=
		strings.TrimSpace(value)

	// "und" is the standard language tag for undetermined
	// language and preserves compatibility with old clients.
	if languageCode == "" {
		return "und", nil
	}

	if utf8.RuneCountInString(languageCode) >
		MaxLyricsLanguageLength ||
		!lyricsLanguagePattern.MatchString(
			languageCode,
		) {
		return "", ErrInvalidLyricsLanguage
	}

	parts := strings.Split(
		languageCode,
		"-",
	)

	parts[0] =
		strings.ToLower(
			parts[0],
		)

	// Keep subtags stable without pretending to implement
	// the entire BCP-47 canonicalization algorithm here.
	for index := 1; index < len(parts); index++ {
		parts[index] =
			strings.ToLower(
				parts[index],
			)
	}

	return strings.Join(
		parts,
		"-",
	), nil
}

func (s *LyricsService) UpsertLyrics(
	ctx context.Context,
	musicID int,
	artistID int,
	in UpsertLyricsInput,
) (models.TrackLyrics, error) {
	if artistID <= 0 {
		return models.TrackLyrics{},
			ErrUnauthorized
	}

	plainLyrics :=
		strings.TrimSpace(
			in.PlainLyrics,
		)

	if utf8.RuneCountInString(
		plainLyrics,
	) > MaxPlainLyricsCharacters {
		return models.TrackLyrics{},
			ErrLyricsTooLong
	}

	if len(in.SyncedLines) >
		MaxSyncedLyricLines {
		return models.TrackLyrics{},
			ErrTooManyLyricLines
	}

	syncedLines := make(
		[]models.LyricLine,
		0,
		len(in.SyncedLines),
	)

	if err := validateLyricWords(in.SyncedLines); err != nil {
		return models.TrackLyrics{}, err
	}
	var previousTime int64 = -1
	var previousEndMS int64

	for _, line := range in.SyncedLines {
		text :=
			strings.TrimSpace(
				line.Text,
			)

		if text == "" {
			return models.TrackLyrics{},
				ErrLyricLineRequired
		}

		if utf8.RuneCountInString(
			text,
		) > MaxLyricLineCharacters {
			return models.TrackLyrics{},
				ErrLyricLineTooLong
		}

		if line.TimeMS < 0 {
			return models.TrackLyrics{},
				ErrInvalidLyricTimestamp
		}

		if line.EndMS < 0 {
			return models.TrackLyrics{},
				ErrInvalidLyricTimestamp
		}

		if line.EndMS != 0 &&
			line.EndMS <= line.TimeMS {
			return models.TrackLyrics{},
				ErrInvalidLyricRange
		}

		if previousEndMS > line.TimeMS {
			return models.TrackLyrics{},
				ErrOverlappingLyricRanges
		}

		if line.TimeMS <= previousTime {
			return models.TrackLyrics{},
				ErrLyricTimestampsNotIncreasing
		}

		previousTime = line.TimeMS
		previousEndMS = line.EndMS

		syncedLines = append(
			syncedLines,
			models.LyricLine{
				TimeMS: line.TimeMS,
				EndMS:  line.EndMS,
				Text:   text,
				Words:  line.Words,
			},
		)
	}

	lyricsType, err :=
		normalizeLyricsType(
			in.LyricsType,
			plainLyrics,
			syncedLines,
		)
	if err != nil {
		return models.TrackLyrics{}, err
	}

	languageCode, err :=
		normalizeLyricsLanguage(
			in.LanguageCode,
		)
	if err != nil {
		return models.TrackLyrics{}, err
	}

	switch lyricsType {
	case models.LyricsTypePlain:
		if plainLyrics == "" {
			return models.TrackLyrics{},
				ErrPlainLyricsRequired
		}

		// PLAIN means there is intentionally no timing data.
		syncedLines =
			[]models.LyricLine{}

	case models.LyricsTypeSynced:
		if len(syncedLines) == 0 {
			return models.TrackLyrics{},
				ErrSyncedLyricsRequired
		}

		// Keep the existing convenience behavior: artists
		// synchronizing line-by-line do not need to duplicate
		// the complete plain-text lyric body manually.
		if plainLyrics == "" {
			lines := make(
				[]string,
				0,
				len(syncedLines),
			)

			for _, line := range syncedLines {
				lines = append(
					lines,
					line.Text,
				)
			}

			plainLyrics =
				strings.Join(
					lines,
					"\n",
				)
		}

	case models.LyricsTypeInstrumental:
		if plainLyrics != "" ||
			len(syncedLines) > 0 {
			return models.TrackLyrics{},
				ErrInstrumentalHasLyrics
		}

		plainLyrics = ""
		syncedLines =
			[]models.LyricLine{}
	}

	lyrics, err :=
		s.repo.UpsertOwned(
			ctx,
			musicID,
			artistID,
			lyricsType,
			languageCode,
			plainLyrics,
			syncedLines,
		)

	if err != nil {
		if errors.Is(
			err,
			pgx.ErrNoRows,
		) {
			return models.TrackLyrics{},
				ErrMusicNotFound
		}

		return models.TrackLyrics{}, err
	}

	return lyrics, nil
}

func (s *LyricsService) DeleteLyrics(
	ctx context.Context,
	musicID int,
	artistID int,
) error {
	if artistID <= 0 {
		return ErrUnauthorized
	}

	err := s.repo.DeleteOwned(
		ctx,
		musicID,
		artistID,
	)

	if err != nil {
		if errors.Is(
			err,
			pgx.ErrNoRows,
		) {
			return ErrLyricsNotFound
		}

		return err
	}

	return nil
}

func IsLyricsValidationError(
	err error,
) bool {
	return errors.Is(
		err,
		ErrLyricsRequired,
	) ||
		errors.Is(
			err,
			ErrLyricsTooLong,
		) ||
		errors.Is(
			err,
			ErrTooManyLyricLines,
		) ||
		errors.Is(
			err,
			ErrLyricLineRequired,
		) ||
		errors.Is(
			err,
			ErrLyricLineTooLong,
		) ||
		errors.Is(
			err,
			ErrInvalidLyricTimestamp,
		) ||
		errors.Is(
			err,
			ErrInvalidLyricRange,
		) ||
		errors.Is(
			err,
			ErrOverlappingLyricRanges,
		) ||
		errors.Is(
			err,
			ErrLyricTimestampsNotIncreasing,
		) ||
		errors.Is(
			err,
			ErrInvalidLyricsType,
		) ||
		errors.Is(
			err,
			ErrInvalidLyricsLanguage,
		) ||
		errors.Is(
			err,
			ErrPlainLyricsRequired,
		) ||
		errors.Is(
			err,
			ErrSyncedLyricsRequired,
		) ||
		errors.Is(
			err,
			ErrInstrumentalHasLyrics,
		)
}

// Keep validation errors compatible with the existing HTTP error mapper.
func validateLyricWords(lines []models.LyricLine) error {
	total := 0
	for index, line := range lines {
		total += len(line.Words)
		if total > 30000 || len(line.Words) > 1000 {
			return ErrTooManyLyricLines
		}
		previous := line.TimeMS
		text := make([]string, 0, len(line.Words))
		for _, word := range line.Words {
			if word.StartMS < previous || word.EndMS < word.StartMS {
				return ErrInvalidLyricRange
			}
			if line.EndMS != 0 && word.EndMS > line.EndMS {
				return ErrInvalidLyricRange
			}
			if index+1 < len(lines) && word.EndMS > lines[index+1].TimeMS {
				return ErrOverlappingLyricRanges
			}
			if strings.TrimSpace(word.Text) == "" {
				return ErrLyricLineRequired
			}
			if utf8.RuneCountInString(word.Text) > MaxLyricLineCharacters {
				return ErrLyricLineTooLong
			}
			previous = word.EndMS
			text = append(text, word.Text)
		}
		if len(text) > 0 && strings.Join(text, " ") != strings.Join(strings.Fields(line.Text), " ") {
			return ErrLyricLineRequired
		}
	}
	return nil
}
