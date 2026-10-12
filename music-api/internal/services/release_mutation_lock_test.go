package services

import (
	"context"
	"errors"
	"testing"

	"music-api/internal/models"
)

type releaseMutationTestRepository struct {
	release models.Release

	updateCalled      bool
	deleteCalled      bool
	addTrackCalled    bool
	removeTrackCalled bool
}

func (r *releaseMutationTestRepository) Create(
	ctx context.Context,
	release models.Release,
) (models.Release, error) {
	return release, nil
}

func (r *releaseMutationTestRepository) GetByID(
	ctx context.Context,
	id int,
) (models.Release, error) {
	return r.release, nil
}

func (r *releaseMutationTestRepository) GetByArtistID(
	ctx context.Context,
	artistID int,
) ([]models.Release, error) {
	return nil, nil
}

func (r *releaseMutationTestRepository) GetPublicByID(
	ctx context.Context,
	id int,
) (models.Release, error) {
	return r.release, nil
}

func (r *releaseMutationTestRepository) GetPublicByArtistID(
	ctx context.Context,
	artistID int,
) ([]models.Release, error) {
	return nil, nil
}

func (r *releaseMutationTestRepository) GetPublicTracks(
	ctx context.Context,
	releaseID int,
) ([]models.Music, error) {
	return nil, nil
}

func (r *releaseMutationTestRepository) GetTracks(
	ctx context.Context,
	releaseID int,
) ([]models.Music, error) {
	return nil, nil
}

func (r *releaseMutationTestRepository) AddTrack(
	ctx context.Context,
	releaseID int,
	artistID int,
	musicID int,
	trackNumber int,
) error {
	r.addTrackCalled = true

	return nil
}

func (r *releaseMutationTestRepository) RemoveTrack(
	ctx context.Context,
	releaseID int,
	artistID int,
	musicID int,
) error {
	r.removeTrackCalled = true

	return nil
}

func (r *releaseMutationTestRepository) Update(
	ctx context.Context,
	release models.Release,
) (models.Release, error) {
	r.updateCalled = true

	return release, nil
}

func (r *releaseMutationTestRepository) Delete(
	ctx context.Context,
	id int,
	artistID int,
) error {
	r.deleteCalled = true

	return nil
}

func publishedReleaseFixture() models.Release {
	return models.Release{
		ID:          9,
		ArtistID:    4,
		Title:       "Published Release",
		ReleaseType: models.ReleaseTypeSingle,
		IsPublished: true,
	}
}

func draftReleaseFixture() models.Release {
	return models.Release{
		ID:          10,
		ArtistID:    4,
		Title:       "Draft Release",
		ReleaseType: models.ReleaseTypeSingle,
		IsPublished: false,
	}
}

func TestReleaseServicePublishedReleaseBlocksUpdate(t *testing.T) {
	repo := &releaseMutationTestRepository{
		release: publishedReleaseFixture(),
	}

	service := NewReleaseService(repo)

	_, err := service.UpdateRelease(
		context.Background(),
		9,
		4,
		UpdateReleaseInput{
			Title:       "Changed Title",
			ReleaseType: models.ReleaseTypeSingle,
		},
	)

	if !errors.Is(
		err,
		ErrPublishedReleaseLocked,
	) {
		t.Fatalf(
			"UpdateRelease() error = %v, want %v",
			err,
			ErrPublishedReleaseLocked,
		)
	}

	if repo.updateCalled {
		t.Fatal(
			"repository Update must not be called for a published release",
		)
	}
}

func TestReleaseServicePublishedReleaseAllowsDelete(t *testing.T) {
	repo := &releaseMutationTestRepository{
		release: publishedReleaseFixture(),
	}
	service := NewReleaseService(repo)

	if err := service.DeleteRelease(context.Background(), 9, 4); err != nil {
		t.Fatalf("DeleteRelease() error = %v", err)
	}
	if !repo.deleteCalled {
		t.Fatal("repository Delete must be called for an owned published release")
	}
}

func TestReleaseServicePublishedReleaseRejectsOtherArtistDelete(t *testing.T) {
	repo := &releaseMutationTestRepository{
		release: publishedReleaseFixture(),
	}
	service := NewReleaseService(repo)

	err := service.DeleteRelease(context.Background(), 9, 99)
	if !errors.Is(err, ErrReleaseNotFound) {
		t.Fatalf("DeleteRelease() error = %v, want %v", err, ErrReleaseNotFound)
	}
	if repo.deleteCalled {
		t.Fatal("repository Delete must not be called for another artist's release")
	}
}

func TestReleaseServicePublishedReleaseBlocksAddTrack(t *testing.T) {
	repo := &releaseMutationTestRepository{
		release: publishedReleaseFixture(),
	}

	service := NewReleaseService(repo)

	err := service.AddTrack(
		context.Background(),
		9,
		4,
		36,
		2,
	)

	if !errors.Is(
		err,
		ErrPublishedReleaseLocked,
	) {
		t.Fatalf(
			"AddTrack() error = %v, want %v",
			err,
			ErrPublishedReleaseLocked,
		)
	}

	if repo.addTrackCalled {
		t.Fatal(
			"repository AddTrack must not be called for a published release",
		)
	}
}

func TestReleaseServicePublishedReleaseBlocksRemoveTrack(t *testing.T) {
	repo := &releaseMutationTestRepository{
		release: publishedReleaseFixture(),
	}

	service := NewReleaseService(repo)

	err := service.RemoveTrack(
		context.Background(),
		9,
		4,
		36,
	)

	if !errors.Is(
		err,
		ErrPublishedReleaseLocked,
	) {
		t.Fatalf(
			"RemoveTrack() error = %v, want %v",
			err,
			ErrPublishedReleaseLocked,
		)
	}

	if repo.removeTrackCalled {
		t.Fatal(
			"repository RemoveTrack must not be called for a published release",
		)
	}
}

func TestReleaseServiceDraftReleaseAllowsUpdate(t *testing.T) {
	repo := &releaseMutationTestRepository{
		release: draftReleaseFixture(),
	}

	service := NewReleaseService(repo)

	_, err := service.UpdateRelease(
		context.Background(),
		10,
		4,
		UpdateReleaseInput{
			Title:       "Updated Draft",
			ReleaseType: models.ReleaseTypeSingle,
		},
	)

	if err != nil {
		t.Fatalf(
			"UpdateRelease() unexpected error = %v",
			err,
		)
	}

	if !repo.updateCalled {
		t.Fatal(
			"repository Update should be called for a draft release",
		)
	}
}

func TestReleaseServiceDraftReleaseAllowsAddTrack(t *testing.T) {
	repo := &releaseMutationTestRepository{
		release: draftReleaseFixture(),
	}

	service := NewReleaseService(repo)

	err := service.AddTrack(
		context.Background(),
		10,
		4,
		36,
		1,
	)

	if err != nil {
		t.Fatalf(
			"AddTrack() unexpected error = %v",
			err,
		)
	}

	if !repo.addTrackCalled {
		t.Fatal(
			"repository AddTrack should be called for a draft release",
		)
	}
}
