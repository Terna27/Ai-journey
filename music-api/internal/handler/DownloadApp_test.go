package handler

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestDownloadApp_DefaultRedirect(t *testing.T) {
	os.Unsetenv("SALEMX_APK_URL")
	os.Unsetenv("SALEMX_APK_PATH")

	h := &MusicHandler{}
	req := httptest.NewRequest(http.MethodGet, "/salemx.apk", nil)
	rr := httptest.NewRecorder()

	h.DownloadApp(rr, req)

	if rr.Code != http.StatusFound {
		t.Fatalf("expected status 302, got %d", rr.Code)
	}

	loc := rr.Header().Get("Location")
	if loc != defaultSalemXMobileAPKURL {
		t.Fatalf("expected redirect to %s, got %s", defaultSalemXMobileAPKURL, loc)
	}
}

func TestDownloadApp_EnvOverrideRedirect(t *testing.T) {
	customURL := "https://example.com/custom.apk"
	t.Setenv("SALEMX_APK_URL", customURL)

	h := &MusicHandler{}
	req := httptest.NewRequest(http.MethodGet, "/salemx.apk", nil)
	rr := httptest.NewRecorder()

	h.DownloadApp(rr, req)

	if rr.Code != http.StatusFound {
		t.Fatalf("expected status 302, got %d", rr.Code)
	}

	loc := rr.Header().Get("Location")
	if loc != customURL {
		t.Fatalf("expected redirect to %s, got %s", customURL, loc)
	}
}

func TestDownloadApp_ServeLocalFile(t *testing.T) {
	tmpDir := t.TempDir()
	apkFile := filepath.Join(tmpDir, "test.apk")
	if err := os.WriteFile(apkFile, []byte("fake apk binary"), 0644); err != nil {
		t.Fatal(err)
	}

	t.Setenv("SALEMX_APK_PATH", apkFile)

	h := &MusicHandler{}
	req := httptest.NewRequest(http.MethodGet, "/salemx.apk", nil)
	rr := httptest.NewRecorder()

	h.DownloadApp(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rr.Code)
	}

	ct := rr.Header().Get("Content-Type")
	if ct != "application/vnd.android.package-archive" {
		t.Fatalf("expected Content-Type application/vnd.android.package-archive, got %s", ct)
	}
}

func TestDownloadApp_UniversalCompatibilityRedirect(t *testing.T) {
	os.Unsetenv("SALEMX_APK_URL")
	os.Unsetenv("SALEMX_APK_PATH")

	h := &MusicHandler{}
	for _, target := range []string{
		"/salemx.apk?arch=universal",
		"/salemx-mobile-universal.apk",
		"/salemx-mobile-v1.0.2-release.apk",
	} {
		req := httptest.NewRequest(http.MethodGet, target, nil)
		rr := httptest.NewRecorder()
		h.DownloadApp(rr, req)

		if rr.Code != http.StatusFound {
			t.Fatalf("%s: expected status 302, got %d", target, rr.Code)
		}
		if loc := rr.Header().Get("Location"); loc != universalSalemXMobileAPKURL {
			t.Fatalf("%s: expected redirect to %s, got %s", target, universalSalemXMobileAPKURL, loc)
		}
	}
}
