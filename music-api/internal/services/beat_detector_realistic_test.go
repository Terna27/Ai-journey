package services

import (
	"math"
	"math/rand"
	"testing"
)

type BenchmarkCase struct {
	Name            string
	DurationSec     float64
	ExpectedBPM     float64
	GroundTruthMS   []float64
	Generator       func(sampleRate int, durationSec float64) []float64
	ExpectAmbiguous bool
	ExpectSilence   bool
}

// computeMetrics compares detected beat timestamps with ground truth within tolerance window (default 100ms)
func computeMetrics(detected []float64, groundTruth []float64, toleranceMS float64) (precision, recall, f1 float64) {
	if len(groundTruth) == 0 {
		if len(detected) == 0 {
			return 1.0, 1.0, 1.0
		}
		return 0.0, 1.0, 0.0
	}
	if len(detected) == 0 {
		return 1.0, 0.0, 0.0
	}

	matchedGT := make(map[int]bool)
	truePositives := 0

	for _, d := range detected {
		bestMatch := -1
		minDiff := toleranceMS
		for i, gt := range groundTruth {
			if matchedGT[i] {
				continue
			}
			diff := math.Abs(d - gt)
			if diff <= minDiff {
				minDiff = diff
				bestMatch = i
			}
		}
		if bestMatch != -1 {
			truePositives++
			matchedGT[bestMatch] = true
		}
	}

	precision = float64(truePositives) / float64(len(detected))
	recall = float64(truePositives) / float64(len(groundTruth))
	if precision+recall > 0 {
		f1 = 2 * (precision * recall) / (precision + recall)
	}
	return precision, recall, f1
}

func TestBeatDetectorService_RealisticAudioValidation(t *testing.T) {
	const sampleRate = 22050
	toleranceMS := 100.0 // 100ms tolerance window

	cases := []BenchmarkCase{
		{
			Name:        "1. Straight 4/4 Rhythm (120 BPM)",
			DurationSec: 6.0,
			ExpectedBPM: 120.0,
			Generator: func(sr int, dur float64) []float64 {
				samples := make([]float64, int(float64(sr)*dur))
				interval := int(0.5 * float64(sr)) // 500ms
				for i := 0; i < len(samples); i++ {
					offset := i % interval
					if offset < int(0.03*float64(sr)) { // 30ms kick drum hit
						samples[i] = 0.9 * math.Sin(2*math.Pi*80.0*float64(offset)/float64(sr))
					} else {
						samples[i] = 0.02 * (rand.Float64() - 0.5)
					}
				}
				return samples
			},
		},
		{
			Name:        "2. Medium Tempo 4/4 (90 BPM)",
			DurationSec: 6.0,
			ExpectedBPM: 90.0,
			Generator: func(sr int, dur float64) []float64 {
				samples := make([]float64, int(float64(sr)*dur))
				interval := int((60.0 / 90.0) * float64(sr)) // 666.7ms
				for i := 0; i < len(samples); i++ {
					offset := i % interval
					if offset < int(0.04*float64(sr)) {
						samples[i] = 0.85 * math.Sin(2*math.Pi*90.0*float64(offset)/float64(sr))
					} else {
						samples[i] = 0.02 * (rand.Float64() - 0.5)
					}
				}
				return samples
			},
		},
		{
			Name:        "3. Fast Dance Tempo (140 BPM)",
			DurationSec: 6.0,
			ExpectedBPM: 140.0,
			Generator: func(sr int, dur float64) []float64 {
				samples := make([]float64, int(float64(sr)*dur))
				interval := int((60.0 / 140.0) * float64(sr)) // 428.5ms
				for i := 0; i < len(samples); i++ {
					offset := i % interval
					if offset < int(0.025*float64(sr)) {
						samples[i] = 0.95 * math.Sin(2*math.Pi*110.0*float64(offset)/float64(sr))
					} else {
						samples[i] = 0.01 * (rand.Float64() - 0.5)
					}
				}
				return samples
			},
		},
		{
			Name:        "4. Syncopated Funk Rhythm (Accents on off-beats)",
			DurationSec: 6.0,
			ExpectedBPM: 120.0,
			Generator: func(sr int, dur float64) []float64 {
				samples := make([]float64, int(float64(sr)*dur))
				beatInterval := int(0.5 * float64(sr))
				halfBeat := beatInterval / 2
				for i := 0; i < len(samples); i++ {
					beatIdx := i / beatInterval
					offset := i % beatInterval
					isSyncopatedHit := (beatIdx%2 == 1 && offset >= halfBeat && offset < halfBeat+int(0.03*float64(sr)))
					isRegularHit := (offset < int(0.03*float64(sr)))
					if isRegularHit || isSyncopatedHit {
						samples[i] = 0.8 * math.Sin(2*math.Pi*120.0*float64(offset)/float64(sr))
					}
				}
				return samples
			},
		},
		{
			Name:        "5. Quiet Intro and Outro (Fade in from silence)",
			DurationSec: 8.0,
			ExpectedBPM: 120.0,
			Generator: func(sr int, dur float64) []float64 {
				samples := make([]float64, int(float64(sr)*dur))
				interval := int(0.5 * float64(sr))
				for i := 0; i < len(samples); i++ {
					tSec := float64(i) / float64(sr)
					envelope := 1.0
					if tSec < 2.0 {
						envelope = tSec / 2.0 // fade in
					} else if tSec > 6.0 {
						envelope = (8.0 - tSec) / 2.0 // fade out
					}
					offset := i % interval
					if offset < int(0.03*float64(sr)) {
						samples[i] = envelope * 0.9 * math.Sin(2*math.Pi*90.0*float64(offset)/float64(sr))
					}
				}
				return samples
			},
		},
		{
			Name:            "6. Ambient Drone / Non-Rhythmic Atmospheric Music",
			DurationSec:     5.0,
			ExpectAmbiguous: true,
			Generator: func(sr int, dur float64) []float64 {
				samples := make([]float64, int(float64(sr)*dur))
				// Smooth non-percussive drone without rhythmic onsets
				for i := 0; i < len(samples); i++ {
					t := float64(i) / float64(sr)
					samples[i] = 0.3*math.Sin(2*math.Pi*150.0*t) + 0.2*math.Sin(2*math.Pi*225.0*t)
				}
				return samples
			},
		},
		{
			Name:          "7. Pure Silence & Low Energy (< -45 dB)",
			DurationSec:   4.0,
			ExpectSilence: true,
			Generator: func(sr int, dur float64) []float64 {
				return make([]float64, int(float64(sr)*dur))
			},
		},
	}

	detector := NewBeatDetectorService("", nil)

	t.Logf("=== REALISTIC AUDIO DATASET BENCHMARK RESULTS ===")
	for _, tc := range cases {
		samples := tc.Generator(sampleRate, tc.DurationSec)
		result, err := detector.AnalyzePCM(samples, sampleRate, int64(tc.DurationSec*1000))
		if err != nil {
			t.Fatalf("[%s] unexpected error: %v", tc.Name, err)
		}

		if tc.ExpectSilence {
			if result.Status != "low_energy" {
				t.Errorf("[%s] expected status 'low_energy', got '%s'", tc.Name, result.Status)
			}
			t.Logf("✓ [%s] Properly rejected as low energy (0 beats fabricated)", tc.Name)
			continue
		}

		if tc.ExpectAmbiguous {
			if result.Status != "ambiguous" && len(result.Beats) > 2 {
				t.Errorf("[%s] expected ambiguous status or <= 2 beats, got status=%s beats=%d", tc.Name, result.Status, len(result.Beats))
			}
			t.Logf("✓ [%s] Non-rhythmic ambient audio handled safely (status: %s)", tc.Name, result.Status)
			continue
		}

		// Calculate ground truth timestamps for rhythmic cases
		intervalMS := (60.0 / tc.ExpectedBPM) * 1000.0
		var groundTruth []float64
		for ts := 0.0; ts < tc.DurationSec*1000; ts += intervalMS {
			groundTruth = append(groundTruth, ts)
		}

		precision, recall, f1 := computeMetrics(result.Beats, groundTruth, toleranceMS)
		bpmError := math.Abs(result.BPM - tc.ExpectedBPM)

		t.Logf("✓ [%s] Status: %s | BPM: %.1f (expected %.1f, err=%.1f) | Precision: %.2f | Recall: %.2f | F1: %.2f | Confidence: %.2f",
			tc.Name, result.Status, result.BPM, tc.ExpectedBPM, bpmError, precision, recall, f1, result.Confidence)

		if bpmError > 10.0 {
			t.Errorf("[%s] BPM error too high: expected %.1f, got %.1f", tc.Name, tc.ExpectedBPM, result.BPM)
		}
		if f1 < 0.65 {
			t.Errorf("[%s] F1 score below threshold: %.2f (Precision: %.2f, Recall: %.2f)", tc.Name, f1, precision, recall)
		}
	}
}
