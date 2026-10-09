package handler

import (
	"net/http"
	"os"
	"path/filepath"
)

var candidateAPKPaths = []string{
	os.Getenv("SALEMX_APK_PATH"),
	"../apk-server/salemx-dev.apk",
	"apk-server/salemx-dev.apk",
	"frontend/public/salemx.apk",
	"../frontend/public/salemx.apk",
	"/home/recoding/Downloads/application-9cacbc11-bf3d-4aad-a1c9-732473a6fe11.apk",
}

func (h *MusicHandler) DownloadApp(w http.ResponseWriter, r *http.Request) {
	for _, p := range candidateAPKPaths {
		if p == "" {
			continue
		}
		resolved, err := filepath.EvalSymlinks(p)
		if err == nil {
			if info, err := os.Stat(resolved); err == nil && !info.IsDir() {
				w.Header().Set("Content-Type", "application/vnd.android.package-archive")
				w.Header().Set("Content-Disposition", "attachment; filename=\"salemx.apk\"")
				http.ServeFile(w, r, resolved)
				return
			}
		}
		if info, err := os.Stat(p); err == nil && !info.IsDir() {
			w.Header().Set("Content-Type", "application/vnd.android.package-archive")
			w.Header().Set("Content-Disposition", "attachment; filename=\"salemx.apk\"")
			http.ServeFile(w, r, p)
			return
		}
	}

	WriteError(w, http.StatusNotFound, "FILE_NOT_FOUND", "Salem-X APK build is not currently available for download")
}
