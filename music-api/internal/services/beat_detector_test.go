package services

import (
	"math"
	"net"
	"testing"
)

func TestBeatDetectorService_AnalyzePCM_Silence(t *testing.T) {
	detector := NewBeatDetectorService("", nil)
	silentSamples := make([]float64, 22050*2) // 2 seconds of silence

	result, err := detector.AnalyzePCM(silentSamples, 22050, 2000)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if result.Status != "low_energy" {
		t.Errorf("expected status 'low_energy', got '%s'", result.Status)
	}
	if len(result.Beats) != 0 {
		t.Errorf("expected 0 beats for silent audio, got %d", len(result.Beats))
	}
}

func TestBeatDetectorService_AnalyzePCM_RhythmicPulse(t *testing.T) {
	detector := NewBeatDetectorService("", nil)
	sampleRate := 22050
	durationSec := 5.0
	totalSamples := int(float64(sampleRate) * durationSec)
	samples := make([]float64, totalSamples)

	// Generate 120 BPM synthetic pulses (one pulse every 500ms)
	pulseIntervalSamples := int(0.5 * float64(sampleRate))
	pulseWidthSamples := int(0.02 * float64(sampleRate)) // 20ms pulse

	for i := 0; i < totalSamples; i++ {
		offsetInInterval := i % pulseIntervalSamples
		if offsetInInterval < pulseWidthSamples {
			// Windowed sine wave
			w := 0.5 * (1.0 - math.Cos(2.0*math.Pi*float64(offsetInInterval)/float64(pulseWidthSamples)))
			samples[i] = w * 0.8 * math.Sin(2.0*math.Pi*440.0*float64(i)/float64(sampleRate))
		} else {
			samples[i] = 0.01 * (float64(i%100)/100.0 - 0.5) // slight noise
		}
	}

	result, err := detector.AnalyzePCM(samples, sampleRate, 5000)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if result.Status != "success" {
		t.Fatalf("expected status 'success', got '%s'", result.Status)
	}

	if len(result.Beats) == 0 {
		t.Fatalf("expected detected beats, got 0")
	}

	// 120 BPM means ~500ms interval
	if result.BPM < 110 || result.BPM > 130 {
		t.Errorf("expected BPM near 120, got %.1f", result.BPM)
	}
}

func TestBeatDetectorService_AnalyzePCM_ShortAudio(t *testing.T) {
	detector := NewBeatDetectorService("", nil)
	shortSamples := make([]float64, 50) // too short

	result, err := detector.AnalyzePCM(shortSamples, 22050, 100)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if result.Status != "failed" {
		t.Errorf("expected status 'failed' for short audio, got '%s'", result.Status)
	}
}

func TestIsPrivateOrLocalIP_Comprehensive(t *testing.T) {
	testCases := []struct {
		ip       string
		expected bool
	}{
		// IPv4 Loopback
		{"127.0.0.1", true},
		{"127.0.0.2", true},
		{"127.255.255.255", true},
		// IPv6 Loopback
		{"::1", true},
		// IPv4-mapped IPv6 loopback
		{"::ffff:127.0.0.1", true},
		{"::ffff:10.0.0.1", true},
		{"::ffff:192.168.1.1", true},
		// RFC 1918 Private
		{"10.0.0.1", true},
		{"10.255.255.255", true},
		{"172.16.0.1", true},
		{"172.31.255.255", true},
		{"192.168.0.1", true},
		{"192.168.255.255", true},
		// Link-Local (Cloud metadata)
		{"169.254.169.254", true},
		{"fe80::1", true},
		// Carrier-Grade NAT (RFC 6598)
		{"100.64.0.1", true},
		{"100.127.255.255", true},
		// Multicast
		{"224.0.0.1", true},
		{"ff02::1", true},
		// Unspecified / Broadcast
		{"0.0.0.0", true},
		{"::", true},
		{"255.255.255.255", true},
		// Test nets
		{"192.0.2.1", true},
		{"198.51.100.1", true},
		{"203.0.113.1", true},

		// Valid Public IPs (Must be permitted)
		{"8.8.8.8", false},
		{"1.1.1.1", false},
		{"104.16.132.229", false}, // Cloudflare
		{"151.101.1.140", false},
	}

	for _, tc := range testCases {
		parsed := net.ParseIP(tc.ip)
		if parsed == nil {
			t.Fatalf("failed to parse IP: %s", tc.ip)
		}
		actual := IsPrivateOrLocalIP(parsed)
		if actual != tc.expected {
			t.Errorf("IsPrivateOrLocalIP(%s): expected %v, got %v", tc.ip, tc.expected, actual)
		}
	}
}

func TestValidateAudioURL_Security(t *testing.T) {
	// Forbidden schemes, hosts, IPs, and suffix spoofing
	forbidden := []string{
		"http://example.com/audio.mp3",
		"http://127.0.0.1:8080/audio.mp3",
		"http://localhost:3000/audio.mp3",
		"http://169.254.169.254/metadata",
		"http://10.0.0.5/audio.mp3",
		"file:///etc/passwd",
		"https://evil-untrusted-cdn.com/song.mp3",
		// Suffix matching attacks (must NOT match r2.dev)
		"https://evilr2.dev/audio.mp3",
		"https://attackerr2.dev/audio.mp3",
		"https://r2.dev.attacker.com/audio.mp3",
		"https://salemx.onrender.com.attacker.com/audio.mp3",
		// Direct IP in URL
		"https://127.0.0.1/audio.mp3",
		"https://169.254.169.254/audio.mp3",
	}

	for _, u := range forbidden {
		if err := ValidateAudioURL(u); err == nil {
			t.Errorf("expected security error for forbidden URL %q, got nil", u)
		}
	}

	// Permitted hosts
	permitted := []string{
		"https://pub-1234.r2.dev/audio/sample.mp3",
		"https://r2.dev/tracks/sample.mp3",
		"https://salemx.r2.cloudflarestorage.com/tracks/song.mp3",
		"https://salemx.onrender.com/media/audio.mp3",
		"https://res.cloudinary.com/salemx/audio.mp3",
		"https://media.salemx.com/audio.mp3",
		"/tmp/test_fixture.mp3",
		"file:///tmp/test_fixture.mp3",
	}

	for _, u := range permitted {
		if err := ValidateAudioURL(u); err != nil {
			t.Errorf("expected URL %q to be permitted, got error: %v", u, err)
		}
	}
}
