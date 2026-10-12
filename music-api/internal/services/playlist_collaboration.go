package services

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"music-api/internal/models"
	"music-api/internal/repository"
	"regexp"
	"strings"
	"time"
)

var ErrInvalidPlaylistInvite = errors.New("invite code is invalid or expired")
var ErrCollaborationLimit = errors.New("playlist has reached its member limit")
var inviteCodePattern = regexp.MustCompile(`^[a-f0-9]{32}$`)

type PlaylistCollaborationRepo interface {
	CollaborationState(context.Context, int64, int) (models.PlaylistCollaboration, error)
	SetCollaboration(context.Context, int64, int, bool) error
	CreatePlaylistInvite(context.Context, int64, int, string, time.Time) error
	JoinPlaylist(context.Context, int, string) (int64, error)
	RemovePlaylistMember(context.Context, int64, int, int) error
	LeavePlaylist(context.Context, int64, int) error
}
type PlaylistCollaborationService struct {
	repo   PlaylistCollaborationRepo
	random io.Reader
}

func NewPlaylistCollaborationService(repo PlaylistCollaborationRepo) *PlaylistCollaborationService {
	return &PlaylistCollaborationService{repo: repo, random: rand.Reader}
}
func collaborationError(err error) error {
	switch {
	case errors.Is(err, repository.ErrPlaylistNotFound):
		return ErrPlaylistNotFound
	case errors.Is(err, repository.ErrPlaylistInviteInvalid):
		return ErrInvalidPlaylistInvite
	case errors.Is(err, repository.ErrPlaylistMemberLimit):
		return ErrCollaborationLimit
	default:
		return err
	}
}
func collaborationActor(id int64, userID int) error {
	if userID <= 0 {
		return ErrUserAuthenticationRequired
	}
	if id <= 0 {
		return ErrPlaylistNotFound
	}
	return nil
}
func (s *PlaylistCollaborationService) State(ctx context.Context, id int64, userID int) (models.PlaylistCollaboration, error) {
	if err := collaborationActor(id, userID); err != nil {
		return models.PlaylistCollaboration{}, err
	}
	state, err := s.repo.CollaborationState(ctx, id, userID)
	return state, collaborationError(err)
}
func (s *PlaylistCollaborationService) SetEnabled(ctx context.Context, id int64, userID int, enabled bool) error {
	if err := collaborationActor(id, userID); err != nil {
		return err
	}
	return collaborationError(s.repo.SetCollaboration(ctx, id, userID, enabled))
}
func (s *PlaylistCollaborationService) Invite(ctx context.Context, id int64, userID int) (models.PlaylistInvite, error) {
	if err := collaborationActor(id, userID); err != nil {
		return models.PlaylistInvite{}, err
	}
	secret := make([]byte, 16)
	if _, err := io.ReadFull(s.random, secret); err != nil {
		return models.PlaylistInvite{}, err
	}
	code := hex.EncodeToString(secret)
	hash := sha256.Sum256([]byte(code))
	expires := time.Now().UTC().Add(7 * 24 * time.Hour)
	err := s.repo.CreatePlaylistInvite(ctx, id, userID, hex.EncodeToString(hash[:]), expires)
	if err != nil {
		return models.PlaylistInvite{}, collaborationError(err)
	}
	return models.PlaylistInvite{Code: code, ExpiresAt: expires}, nil
}
func (s *PlaylistCollaborationService) Join(ctx context.Context, userID int, code string) (int64, error) {
	if userID <= 0 {
		return 0, ErrUserAuthenticationRequired
	}
	code = strings.ToLower(strings.TrimSpace(code))
	if !inviteCodePattern.MatchString(code) {
		return 0, ErrInvalidPlaylistInvite
	}
	hash := sha256.Sum256([]byte(code))
	id, err := s.repo.JoinPlaylist(ctx, userID, hex.EncodeToString(hash[:]))
	return id, collaborationError(err)
}
func (s *PlaylistCollaborationService) Remove(ctx context.Context, id int64, ownerID int, memberID int) error {
	if err := collaborationActor(id, ownerID); err != nil {
		return err
	}
	if memberID <= 0 {
		return ErrPlaylistNotFound
	}
	return collaborationError(s.repo.RemovePlaylistMember(ctx, id, ownerID, memberID))
}
func (s *PlaylistCollaborationService) Leave(ctx context.Context, id int64, userID int) error {
	if err := collaborationActor(id, userID); err != nil {
		return err
	}
	return collaborationError(s.repo.LeavePlaylist(ctx, id, userID))
}
