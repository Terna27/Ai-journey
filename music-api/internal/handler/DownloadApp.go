package handler

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

const (
	defaultSalemXMobileAPKURL   = "https://media.salemx.com.ng/SalemX%20Public/mobile/salemx-mobile-v1.0.3-arm64-release.apk"
	universalSalemXMobileAPKURL = "https://media.salemx.com.ng/SalemX%20Public/mobile/salemx-mobile-v1.0.2-release.apk"
	fallbackSalemXMobileAPKURL  = "https://expo.dev/artifacts/eas/6Rh_adhMKOiQ0MHVo0ZVfVpZSNrbBnCvosT4bwurN88.apk"
	defaultSalemXAPKFilename    = "salemx-mobile-v1.0.3-arm64-release.apk"
)

func getCandidateAPKPaths() []string {
	var paths []string
	if custom := strings.TrimSpace(os.Getenv("SALEMX_APK_PATH")); custom != "" {
		paths = append(paths, custom)
	}
	paths = append(paths, "/app/salemx-mobile.apk", "salemx-mobile.apk", "salemx.apk")
	return paths
}

func wantsUniversalAPK(r *http.Request) bool {
	arch := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("arch")))
	variant := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("variant")))
	path := strings.ToLower(r.URL.Path)
	return arch == "universal" ||
		variant == "universal" ||
		strings.Contains(path, "universal") ||
		strings.Contains(path, "v1.0.2")
}

func (h *MusicHandler) DownloadApp(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
	w.Header().Set("Pragma", "no-cache")
	w.Header().Set("Expires", "0")

	if wantsUniversalAPK(r) {
		http.Redirect(w, r, universalSalemXMobileAPKURL, http.StatusFound)
		return
	}

	if apkURL := strings.TrimSpace(os.Getenv("SALEMX_APK_URL")); apkURL != "" {
		http.Redirect(w, r, apkURL, http.StatusFound)
		return
	}

	for _, p := range getCandidateAPKPaths() {
		if p == "" {
			continue
		}
		resolved, err := filepath.EvalSymlinks(p)
		if err == nil {
			if info, err := os.Stat(resolved); err == nil && !info.IsDir() {
				w.Header().Set("Content-Type", "application/vnd.android.package-archive")
				w.Header().Set("Content-Disposition", "attachment; filename=\""+defaultSalemXAPKFilename+"\"")
				http.ServeFile(w, r, resolved)
				return
			}
		}
		if info, err := os.Stat(p); err == nil && !info.IsDir() {
			w.Header().Set("Content-Type", "application/vnd.android.package-archive")
			w.Header().Set("Content-Disposition", "attachment; filename=\""+defaultSalemXAPKFilename+"\"")
			http.ServeFile(w, r, p)
			return
		}
	}

	http.Redirect(w, r, defaultSalemXMobileAPKURL, http.StatusFound)
}
