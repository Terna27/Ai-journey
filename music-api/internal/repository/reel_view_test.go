package repository

import "testing"

func TestQualifiedReelViewThreshold(t *testing.T) {
	tests := []struct {
		name       string
		durationMS int64
		want       int64
	}{
		{
			name:       "unknown duration uses two seconds",
			durationMS: 0,
			want:       2000,
		},
		{
			name:       "long reel uses two seconds",
			durationMS: 15000,
			want:       2000,
		},
		{
			name:       "short reel uses full duration",
			durationMS: 1500,
			want:       1500,
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got :=
				qualifiedReelViewThreshold(
					test.durationMS,
				)

			if got != test.want {
				t.Fatalf(
					"threshold = %d, want %d",
					got,
					test.want,
				)
			}
		})
	}
}

func TestIsQualifiedReelView(t *testing.T) {
	if isQualifiedReelView(1999, 15000) {
		t.Fatal("1999ms should not qualify")
	}

	if !isQualifiedReelView(2000, 15000) {
		t.Fatal("2000ms should qualify")
	}

	if isQualifiedReelView(1499, 1500) {
		t.Fatal("1499ms should not qualify for a 1500ms reel")
	}

	if !isQualifiedReelView(1500, 1500) {
		t.Fatal("full short reel should qualify")
	}
}

func TestReelCompletionRequiresGenuineWatchTime(t *testing.T) {
	const duration int64 = 10000

	if isReelViewComplete(
		0,
		duration,
		duration,
	) {
		t.Fatal(
			"seeking to the end without watch time must not complete",
		)
	}

	if isReelViewComplete(
		8999,
		duration,
		duration,
	) {
		t.Fatal(
			"less than 90 percent watched must not complete",
		)
	}

	if isReelViewComplete(
		9000,
		9499,
		duration,
	) {
		t.Fatal(
			"position below 95 percent must not complete",
		)
	}

	if !isReelViewComplete(
		9000,
		9500,
		duration,
	) {
		t.Fatal(
			"genuine 90 percent watch with 95 percent position should complete",
		)
	}
}
