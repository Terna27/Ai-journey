package services

import (
	"context"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5"
	"music-api/internal/models"
)

type adminDeleteMusicRepo struct {
	fakeRepo
	calls            int
	actorID, trackID int
	deleteErr        error
}

func (r *adminDeleteMusicRepo) DeleteAsSuperAdmin(ctx context.Context, id, actorID int) error {
	r.calls++
	r.actorID, r.trackID = actorID, id
	return r.deleteErr
}

func TestAdminSongDeleteRejectsNonSuperAdmin(t *testing.T) {
	for _, actor := range []AdminActor{
		{UserID: 1, PlatformRole: models.PlatformRoleUser},
		{UserID: 1, PlatformRole: models.PlatformRoleAdmin},
		{UserID: 0, PlatformRole: models.PlatformRoleSuperAdmin},
	} {
		repo := &adminDeleteMusicRepo{}
		err := NewMusicService(repo).DeleteMusicAsSuperAdmin(context.Background(), 9, actor)
		if !errors.Is(err, ErrAdminInsufficientPrivilege) || repo.calls != 0 {
			t.Fatalf("unauthorized deletion: error=%v, calls=%d", err, repo.calls)
		}
	}
}

func TestAdminSongDeletePassesActorAndTrack(t *testing.T) {
	repo := &adminDeleteMusicRepo{}
	err := NewMusicService(repo).DeleteMusicAsSuperAdmin(context.Background(), 9,
		AdminActor{UserID: 7, PlatformRole: models.PlatformRoleSuperAdmin})
	if err != nil || repo.calls != 1 || repo.actorID != 7 || repo.trackID != 9 {
		t.Fatalf("unexpected deletion: error=%v, repo=%+v", err, repo)
	}
}

func TestAdminSongDeleteTranslatesMissingSong(t *testing.T) {
	repo := &adminDeleteMusicRepo{deleteErr: pgx.ErrNoRows}
	err := NewMusicService(repo).DeleteMusicAsSuperAdmin(context.Background(), 9,
		AdminActor{UserID: 7, PlatformRole: models.PlatformRoleSuperAdmin})
	if !errors.Is(err, ErrMusicNotFound) {
		t.Fatalf("got %v", err)
	}
}
