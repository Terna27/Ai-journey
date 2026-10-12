package services

import (
	"bytes"
	"context"
	"errors"
	"music-api/internal/models"
	"strings"
	"testing"
)

type partyServiceFake struct {
	ListeningPartyRepo
	calls int
	hash  string
	ids   []int32
}

func (f *partyServiceFake) Create(_ context.Context, _ int, _ string, _ string, hash string, ids []int32, duration ...int) error {
	f.calls++
	f.hash = hash
	f.ids = ids
	return nil
}
func (f *partyServiceFake) Join(_ context.Context, _ int, hash string) (string, error) {
	f.calls++
	f.hash = hash
	return "room", nil
}
func (f *partyServiceFake) Event(context.Context, string, int, string, string) error {
	f.calls++
	return nil
}
func (f *partyServiceFake) Control(context.Context, string, int, models.PartyControl) error {
	f.calls++
	return nil
}
func TestPartyCodesAreRandomAndHashed(t *testing.T) {
	f := &partyServiceFake{}
	s := NewListeningPartyService(f)
	s.random = bytes.NewReader(append(bytes.Repeat([]byte{1}, 16), bytes.Repeat([]byte{2}, 16)...))
	id, code, err := s.Create(context.Background(), 1, " Friends ", []int{3, 2})
	if err != nil {
		t.Fatal(err)
	}
	if id != strings.Repeat("01", 16) || code != strings.Repeat("02", 16) || f.hash != partyHash(code) || f.hash == code {
		t.Fatal("incorrect code/hash")
	}
	if len(f.ids) != 2 || f.ids[0] != 3 {
		t.Fatal("queue order changed")
	}
	_, err = s.Join(context.Background(), 2, " "+strings.ToUpper(code)+" ")
	if err != nil || f.hash != partyHash(code) {
		t.Fatal("join normalization failed")
	}
}
func TestPartyValidationRejectsBeforeRepository(t *testing.T) {
	f := &partyServiceFake{}
	s := NewListeningPartyService(f)
	ctx := context.Background()
	id := strings.Repeat("a", 32)
	for _, queue := range [][]int{nil, {0}, {1, 1}, {2147483648}, make([]int, 51)} {
		if _, _, err := s.Create(ctx, 1, "Friends", queue); !errors.Is(err, ErrInvalidPartyRequest) {
			t.Fatal(err)
		}
	}
	if _, _, err := s.Create(ctx, 0, "Friends", []int{1}); !errors.Is(err, ErrUserAuthenticationRequired) {
		t.Fatal(err)
	}
	for _, tc := range []struct{ kind, body string }{{"reaction", "bad"}, {"chat", " "}, {"chat", strings.Repeat("a", 501)}, {"chat", "\x00bad"}, {"html", "hello"}} {
		if err := s.Event(ctx, id, 1, tc.kind, tc.body); !errors.Is(err, ErrInvalidPartyRequest) {
			t.Fatal(err)
		}
	}
	for _, c := range []models.PartyControl{{Kind: "play", Revision: 0}, {Kind: "seek", Revision: 1, PositionMS: -1}, {Kind: "seek", Revision: 1, PositionMS: 86400001}, {Kind: "select", Revision: 1, Index: 50}, {Kind: "unknown", Revision: 1}} {
		if err := s.Control(ctx, id, 1, c); !errors.Is(err, ErrInvalidPartyRequest) {
			t.Fatal(err)
		}
	}
	if f.calls != 0 {
		t.Fatal("invalid input reached repository")
	}
	for _, reaction := range []string{"love", "fire", "clap"} {
		if err := s.Event(ctx, id, 1, "reaction", reaction); err != nil {
			t.Fatal(err)
		}
	}
}
