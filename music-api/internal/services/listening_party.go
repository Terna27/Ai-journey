package services

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"music-api/internal/models"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

var ErrInvalidPartyRequest = errors.New("invalid party request")
var partyIDPattern = regexp.MustCompile(`^[a-f0-9]{32}$`)

type ListeningPartyRepo interface {
	Create(context.Context, int, string, string, string, []int32, ...int) error
	Join(context.Context, int, string) (string, error)
	Snapshot(context.Context, string, int) (models.ListeningParty, error)
	Control(context.Context, string, int, models.PartyControl) error
	Invite(context.Context, string, int, string) error
	Event(context.Context, string, int, string, string) error
	Leave(context.Context, string, int) error
}
type ListeningPartyService struct {
	repo   ListeningPartyRepo
	random io.Reader
}

func NewListeningPartyService(repo ListeningPartyRepo) *ListeningPartyService {
	return &ListeningPartyService{repo: repo, random: rand.Reader}
}
func partyHash(code string) string {
	sum := sha256.Sum256([]byte(code))
	return hex.EncodeToString(sum[:])
}
func (s *ListeningPartyService) secret() (string, error) {
	b := make([]byte, 16)
	if _, err := io.ReadFull(s.random, b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}
func partyActor(id string, user int) error {
	if user <= 0 {
		return ErrUserAuthenticationRequired
	}
	if !partyIDPattern.MatchString(id) {
		return ErrInvalidPartyRequest
	}
	return nil
}
func (s *ListeningPartyService) Create(ctx context.Context, user int, title string, queue []int, duration ...int) (string, string, error) {
	if len(duration) > 1 || len(duration) == 1 && (duration[0] != -1 && (duration[0] < 1 || duration[0] > 1440)) {
		return "", "", ErrInvalidPartyRequest
	}
	if user <= 0 {
		return "", "", ErrUserAuthenticationRequired
	}
	title = strings.TrimSpace(title)
	if utf8.RuneCountInString(title) < 1 || utf8.RuneCountInString(title) > 80 || strings.ContainsAny(title, "\r\n") || len(queue) < 1 || len(queue) > 50 {
		return "", "", ErrInvalidPartyRequest
	}
	ids := make([]int32, 0, len(queue))
	seen := map[int]bool{}
	for _, id := range queue {
		if id < 1 || id > 2147483647 || seen[id] {
			return "", "", ErrInvalidPartyRequest
		}
		seen[id] = true
		ids = append(ids, int32(id))
	}
	id, err := s.secret()
	if err != nil {
		return "", "", err
	}
	code, err := s.secret()
	if err != nil {
		return "", "", err
	}
	err = s.repo.Create(ctx, user, id, title, partyHash(code), ids, duration...)
	return id, code, err
}
func (s *ListeningPartyService) Join(ctx context.Context, user int, code string) (string, error) {
	if user <= 0 {
		return "", ErrUserAuthenticationRequired
	}
	code = strings.ToLower(strings.TrimSpace(code))
	if !partyIDPattern.MatchString(code) {
		return "", ErrInvalidPartyRequest
	}
	return s.repo.Join(ctx, user, partyHash(code))
}
func (s *ListeningPartyService) Snapshot(ctx context.Context, id string, user int) (models.ListeningParty, error) {
	if err := partyActor(id, user); err != nil {
		return models.ListeningParty{}, err
	}
	return s.repo.Snapshot(ctx, id, user)
}
func (s *ListeningPartyService) Control(ctx context.Context, id string, user int, c models.PartyControl) error {
	if err := partyActor(id, user); err != nil {
		return err
	}
	if c.Revision < 1 || c.PositionMS < 0 || c.PositionMS > 86400000 {
		return ErrInvalidPartyRequest
	}
	switch c.Kind {
	case "play", "pause", "seek", "next", "previous":
	case "select":
		if c.Index < 0 || c.Index >= 50 {
			return ErrInvalidPartyRequest
		}
	default:
		return ErrInvalidPartyRequest
	}
	return s.repo.Control(ctx, id, user, c)
}
func (s *ListeningPartyService) Invite(ctx context.Context, id string, user int) (string, error) {
	if err := partyActor(id, user); err != nil {
		return "", err
	}
	code, err := s.secret()
	if err != nil {
		return "", err
	}
	return code, s.repo.Invite(ctx, id, user, partyHash(code))
}
func (s *ListeningPartyService) Event(ctx context.Context, id string, user int, kind, body string) error {
	if err := partyActor(id, user); err != nil {
		return err
	}
	body = strings.TrimSpace(body)
	if kind == "reaction" {
		switch body {
		case "love", "fire", "clap":
		default:
			return ErrInvalidPartyRequest
		}
	} else if kind == "chat" {
		if !utf8.ValidString(body) || utf8.RuneCountInString(body) < 1 || utf8.RuneCountInString(body) > 500 {
			return ErrInvalidPartyRequest
		}
		for _, r := range body {
			if unicode.IsControl(r) && r != '\n' {
				return ErrInvalidPartyRequest
			}
		}
	} else {
		return ErrInvalidPartyRequest
	}
	return s.repo.Event(ctx, id, user, kind, body)
}
func (s *ListeningPartyService) Leave(ctx context.Context, id string, user int) error {
	if err := partyActor(id, user); err != nil {
		return err
	}
	return s.repo.Leave(ctx, id, user)
}
