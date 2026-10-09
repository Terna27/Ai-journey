package handler

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

const defaultSalemXMobileAPKURL = "https://expo.dev/artifacts/eas/nywZ-yJr6zEBhZmFKcsTad7FgkrGH155onThXIxK04Q.apk"

func getCandidateAPKPaths() []string {
	var paths []string
	if custom := strings.TrimSpace(os.Getenv("SALEMX_APK_PATH")); custom != "" {
		paths = append(paths, custom)
	}
	paths = append(paths, "/app/salemx-mobile.apk", "salemx-mobile.apk", "salemx.apk")
	return paths
}

func (h *MusicHandler) DownloadApp(w http.ResponseWriter, r *http.Request) {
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
				w.Header().Set("Content-Disposition", "attachment; filename=\"salemx-mobile.apk\"")
				http.ServeFile(w, r, resolved)
				return
			}
		}
		if info, err := os.Stat(p); err == nil && !info.IsDir() {
			w.Header().Set("Content-Type", "application/vnd.android.package-archive")
			w.Header().Set("Content-Disposition", "attachment; filename=\"salemx-mobile.apk\"")
			http.ServeFile(w, r, p)
			return
		}
	}

	http.Redirect(w, r, defaultSalemXMobileAPKURL, http.StatusFound)
}
