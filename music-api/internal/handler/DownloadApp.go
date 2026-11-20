package handler

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

const defaultSalemXMobileAPKURL = "https://media.salemx.com.ng/SalemX%20Public/mobile/salemx-mobile-v1.0.2-release.apk"
const fallbackSalemXMobileAPKURL = "https://expo.dev/artifacts/eas/STKtqcPY-QXI4HZsuQ6-WELP30qBetM_wuG6t8zbQi4.apk"

func getCandidateAPKPaths() []string {
	var paths []string
	if custom := strings.TrimSpace(os.Getenv("SALEMX_APK_PATH")); custom != "" {
		paths = append(paths, custom)
	}
	paths = append(paths, "/app/salemx-mobile.apk", "salemx-mobile.apk", "salemx.apk")
	return paths
}

func (h *MusicHandler) DownloadApp(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
	w.Header().Set("Pragma", "no-cache")
	w.Header().Set("Expires", "0")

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
				w.Header().Set("Content-Disposition", "attachment; filename=\"salemx-mobile-v1.0.2-release.apk\"")
				http.ServeFile(w, r, resolved)
				return
			}
		}
		if info, err := os.Stat(p); err == nil && !info.IsDir() {
			w.Header().Set("Content-Type", "application/vnd.android.package-archive")
			w.Header().Set("Content-Disposition", "attachment; filename=\"salemx-mobile-v1.0.2-release.apk\"")
			http.ServeFile(w, r, p)
			return
		}
	}

	http.Redirect(w, r, defaultSalemXMobileAPKURL, http.StatusFound)
}
