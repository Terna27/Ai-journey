package services

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"music-api/internal/models"
	"music-api/internal/repository"
	"strings"
	"testing"
	"time"
)

type collaborationTestRepo struct {
	hash   string
	expiry time.Time
	calls  int
	err    error
}

func (r *collaborationTestRepo) CollaborationState(context.Context, int64, int) (models.PlaylistCollaboration, error) {
	r.calls++
	return models.PlaylistCollaboration{}, r.err
}
func (r *collaborationTestRepo) SetCollaboration(context.Context, int64, int, bool) error {
	r.calls++
	return r.err
}
func (r *collaborationTestRepo) CreatePlaylistInvite(_ context.Context, _ int64, _ int, h string, e time.Time) error {
	r.calls++
	r.hash = h
	r.expiry = e
	return r.err
}
func (r *collaborationTestRepo) JoinPlaylist(_ context.Context, _ int, h string) (int64, error) {
	r.calls++
	r.hash = h
	return 12, r.err
}
func (r *collaborationTestRepo) RemovePlaylistMember(context.Context, int64, int, int) error {
	r.calls++
	return r.err
}
func (r *collaborationTestRepo) LeavePlaylist(context.Context, int64, int) error {
	r.calls++
	return r.err
}
func TestCollaborationInviteStoresOnlyHash(t *testing.T) {
	r := &collaborationTestRepo{}
	s := NewPlaylistCollaborationService(r)
	s.random = bytes.NewReader(bytes.Repeat([]byte{171}, 16))
	before := time.Now()
	invite, err := s.Invite(context.Background(), 12, 3)
	if err != nil {
		t.Fatal(err)
	}
	if invite.Code != strings.Repeat("ab", 16) {
		t.Fatalf("unexpected code %q", invite.Code)
	}
	hash := sha256.Sum256([]byte(invite.Code))
	if r.hash != hex.EncodeToString(hash[:]) || r.hash == invite.Code {
		t.Fatal("must store hashed token")
	}
	if !r.expiry.Equal(invite.ExpiresAt) || r.expiry.Before(before.Add(7*24*time.Hour)) || r.expiry.After(time.Now().Add(7*24*time.Hour)) {
		t.Fatal("wrong expiry")
	}
	_, err = s.Join(context.Background(), 4, "  "+strings.ToUpper(invite.Code)+"\n")
	if err != nil || r.hash != hex.EncodeToString(hash[:]) {
		t.Fatal("normalized code must match hash")
	}
}
func TestCollaborationRejectsInvalidInputBeforeRepository(t *testing.T) {
	r := &collaborationTestRepo{}
	s := NewPlaylistCollaborationService(r)
	ctx := context.Background()
	for _, code := range []string{"", "abc", strings.Repeat("z", 32), strings.Repeat("a", 33)} {
		if _, err := s.Join(ctx, 1, code); !errors.Is(err, ErrInvalidPlaylistInvite) {
			t.Fatal(err)
		}
	}
	if _, err := s.Join(ctx, 0, strings.Repeat("a", 32)); !errors.Is(err, ErrUserAuthenticationRequired) {
		t.Fatal(err)
	}
	if err := s.SetEnabled(ctx, 1, 0, true); !errors.Is(err, ErrUserAuthenticationRequired) {
		t.Fatal(err)
	}
	if err := s.Remove(ctx, 1, 2, 0); !errors.Is(err, ErrPlaylistNotFound) {
		t.Fatal(err)
	}
	if r.calls != 0 {
		t.Fatal("invalid request reached repository")
	}
}
func TestCollaborationMapsRepositoryFailures(t *testing.T) {
	for _, tc := range []struct{ input, want error }{{repository.ErrPlaylistNotFound, ErrPlaylistNotFound}, {repository.ErrPlaylistInviteInvalid, ErrInvalidPlaylistInvite}, {repository.ErrPlaylistMemberLimit, ErrCollaborationLimit}} {
		r := &collaborationTestRepo{err: tc.input}
		s := NewPlaylistCollaborationService(r)
		if _, err := s.Join(context.Background(), 1, strings.Repeat("a", 32)); !errors.Is(err, tc.want) {
			t.Fatal(err)
		}
	}
	r := &collaborationTestRepo{}
	s := NewPlaylistCollaborationService(r)
	s.random = bytes.NewReader(nil)
	if _, err := s.Invite(context.Background(), 1, 1); err == nil || r.calls != 0 {
		t.Fatal("random failure must not create invitation")
	}
}
