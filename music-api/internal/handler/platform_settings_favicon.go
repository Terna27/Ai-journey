package handler

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"image"
	_ "image/png"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"path/filepath"
	"regexp"
	"strings"
	"unicode/utf8"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

const (
	maxPlatformFaviconSize        int64 = 2 << 20
	maxPlatformFaviconRequestSize int64 = maxPlatformFaviconSize + (512 << 10)

	platformFaviconMinDimension = 16
	platformFaviconMaxDimension = 2048
)

var svgEventAttrPattern = regexp.MustCompile(`(?i)\bon[a-z]+\s*=`)

type validatedPlatformFavicon struct {
	Data        []byte
	Extension   string
	ContentType string
}

// UpdateFaviconForAdmin replaces the site's active favicon.
//
// PATCH /api/v1/admin/platform/settings/favicon
// multipart field: favicon
//
// The route is protected by JWTAuth + RequireSuperAdmin.
func (h *PlatformSettingsHandler) UpdateFaviconForAdmin(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"user authentication is required",
		)
		return
	}

	if h.CloudinaryService == nil {
		log.Printf("UpdateFaviconForAdmin: R2 media storage service is unavailable")
		WriteError(
			w,
			http.StatusServiceUnavailable,
			"MEDIA_SERVICE_UNAVAILABLE",
			"site favicon media service is unavailable",
		)
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxPlatformFaviconRequestSize)

	if err := r.ParseMultipartForm(1 << 20); err != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) {
			WriteError(
				w,
				http.StatusRequestEntityTooLarge,
				"FAVICON_TOO_LARGE",
				"site favicon must not exceed 2 MB",
			)
			return
		}

		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_MULTIPART_REQUEST",
			"invalid site favicon upload",
		)
		return
	}

	if r.MultipartForm != nil {
		defer r.MultipartForm.RemoveAll()
	}

	favicon, err := validatePlatformFaviconUpload(r.MultipartForm)
	if err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_PLATFORM_FAVICON",
			err.Error(),
		)
		return
	}

	uploaded, err := h.CloudinaryService.UploadObject(
		r.Context(),
		services.MediaUploadInput{
			File:        bytes.NewReader(favicon.Data),
			Filename:    "favicon" + favicon.Extension,
			Folder:      "platform/branding",
			ContentType: favicon.ContentType,
			SizeBytes:   int64(len(favicon.Data)),
		},
	)
	if err != nil {
		log.Printf("UpdateFaviconForAdmin: R2 upload failed: %v", err)
		WriteError(
			w,
			http.StatusInternalServerError,
			"FAVICON_UPLOAD_FAILED",
			"failed to upload site favicon",
		)
		return
	}

	result, err := h.Service.UpdatePlatformFaviconForAdmin(
		r.Context(),
		userID,
		uploaded.URL,
		uploaded.PublicID,
	)
	if err != nil {
		log.Printf("UpdateFaviconForAdmin: persistence failed: %v", err)
		if cleanupErr := h.CloudinaryService.DeleteAsset(r.Context(), uploaded.PublicID, "image"); cleanupErr != nil {
			log.Printf("UpdateFaviconForAdmin: rollback asset cleanup failed for %q: %v", uploaded.PublicID, cleanupErr)
		}

		WriteError(
			w,
			http.StatusInternalServerError,
			"PLATFORM_FAVICON_UPDATE_FAILED",
			"failed to update site favicon",
		)
		return
	}

	h.cleanupPreviousFaviconAsset(r, result.PreviousFaviconPublicID, uploaded.PublicID)
	WriteJSON(w, http.StatusOK, result.PublicSettings)
}

// ResetFaviconForAdmin removes the custom site favicon so clients fall back to
// the built-in neutral placeholder.
//
// DELETE /api/v1/admin/platform/settings/favicon
//
// The route is protected by JWTAuth + RequireSuperAdmin.
func (h *PlatformSettingsHandler) ResetFaviconForAdmin(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"user authentication is required",
		)
		return
	}

	result, err := h.Service.ResetPlatformFaviconForAdmin(r.Context(), userID)
	if err != nil {
		log.Printf("ResetFaviconForAdmin: persistence failed: %v", err)
		WriteError(
			w,
			http.StatusInternalServerError,
			"PLATFORM_FAVICON_RESET_FAILED",
			"failed to reset site favicon",
		)
		return
	}

	h.cleanupPreviousFaviconAsset(r, result.PreviousFaviconPublicID, "")
	WriteJSON(w, http.StatusOK, result.PublicSettings)
}

func (h *PlatformSettingsHandler) cleanupPreviousFaviconAsset(
	r *http.Request,
	previousPublicID *string,
	currentPublicID string,
) {
	if h.CloudinaryService == nil || previousPublicID == nil {
		return
	}

	oldID := strings.TrimSpace(*previousPublicID)
	if oldID == "" || oldID == currentPublicID {
		return
	}

	if err := h.CloudinaryService.DeleteAsset(r.Context(), oldID, "image"); err != nil {
		log.Printf("Favicon cleanup failed for %q: %v", oldID, err)
	}
}

func validatePlatformFaviconUpload(
	form *multipart.Form,
) (*validatedPlatformFavicon, error) {
	if form == nil {
		return nil, fmt.Errorf("multipart form is required")
	}

	files := form.File["favicon"]
	if len(files) != 1 {
		return nil, fmt.Errorf("exactly one favicon file is required")
	}

	for field := range form.File {
		if field != "favicon" {
			return nil, fmt.Errorf("unexpected file field %q", field)
		}
	}

	if len(form.Value) != 0 {
		return nil, fmt.Errorf("unexpected form fields are not allowed")
	}

	header := files[0]
	if header.Size <= 0 {
		return nil, fmt.Errorf("site favicon file is empty")
	}
	if header.Size > maxPlatformFaviconSize {
		return nil, fmt.Errorf("site favicon must not exceed 2 MB")
	}

	extension := strings.ToLower(filepath.Ext(strings.TrimSpace(header.Filename)))
	switch extension {
	case ".ico", ".png", ".svg", ".webp":
	default:
		return nil, fmt.Errorf("site favicon must be an ICO, PNG, SVG, or WebP file")
	}

	file, err := header.Open()
	if err != nil {
		return nil, fmt.Errorf("could not open site favicon")
	}
	defer file.Close()

	data, err := io.ReadAll(io.LimitReader(file, maxPlatformFaviconSize+1))
	if err != nil {
		return nil, fmt.Errorf("could not read site favicon")
	}
	if len(data) == 0 {
		return nil, fmt.Errorf("site favicon file is empty")
	}
	if int64(len(data)) > maxPlatformFaviconSize {
		return nil, fmt.Errorf("site favicon must not exceed 2 MB")
	}

	contentType, err := validateFaviconContent(extension, data)
	if err != nil {
		return nil, err
	}

	return &validatedPlatformFavicon{
		Data:        data,
		Extension:   extension,
		ContentType: contentType,
	}, nil
}

func validateFaviconContent(extension string, data []byte) (string, error) {
	switch extension {
	case ".png":
		if http.DetectContentType(data) != "image/png" {
			return "", fmt.Errorf("site favicon content does not match .png extension")
		}
		cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
		if err != nil || format != "png" {
			return "", fmt.Errorf("site favicon is not a valid PNG image")
		}
		if err := validateFaviconDimensions(cfg.Width, cfg.Height); err != nil {
			return "", err
		}
		return "image/png", nil

	case ".ico":
		if !isValidICO(data) {
			return "", fmt.Errorf("site favicon is not a valid ICO file")
		}
		return "image/x-icon", nil

	case ".webp":
		w, h, ok := parseWebPDimensions(data)
		if !ok {
			return "", fmt.Errorf("site favicon is not a valid WebP image")
		}
		if err := validateFaviconDimensions(w, h); err != nil {
			return "", err
		}
		return "image/webp", nil

	case ".svg":
		if err := validateSVGContent(data); err != nil {
			return "", err
		}
		return "image/svg+xml", nil

	default:
		return "", fmt.Errorf("unsupported favicon extension %q", extension)
	}
}

func validateFaviconDimensions(width, height int) error {
	if width < platformFaviconMinDimension || height < platformFaviconMinDimension {
		return fmt.Errorf("site favicon width and height must each be at least %d pixels", platformFaviconMinDimension)
	}
	if width > platformFaviconMaxDimension || height > platformFaviconMaxDimension {
		return fmt.Errorf("site favicon width and height must not exceed %d pixels", platformFaviconMaxDimension)
	}
	return nil
}

func isValidICO(data []byte) bool {
	if len(data) < 22 {
		return false
	}
	// ICO header: reserved=0, type=1, count>=1.
	if data[0] != 0 || data[1] != 0 || data[2] != 1 || data[3] != 0 {
		return false
	}
	count := int(binary.LittleEndian.Uint16(data[4:6]))
	return count >= 1 && len(data) >= 6+count*16
}

func parseWebPDimensions(data []byte) (int, int, bool) {
	if len(data) < 30 {
		return 0, 0, false
	}
	if string(data[0:4]) != "RIFF" || string(data[8:12]) != "WEBP" {
		return 0, 0, false
	}

	chunk := string(data[12:16])
	switch chunk {
	case "VP8 ":
		if data[23] != 0x9d || data[24] != 0x01 || data[25] != 0x2a {
			return 0, 0, false
		}
		w := int(binary.LittleEndian.Uint16(data[26:28]) & 0x3fff)
		h := int(binary.LittleEndian.Uint16(data[28:30]) & 0x3fff)
		return w, h, true
	case "VP8L":
		if data[20] != 0x2f {
			return 0, 0, false
		}
		bits := binary.LittleEndian.Uint32(data[21:25])
		w := int(bits&0x3fff) + 1
		h := int((bits>>14)&0x3fff) + 1
		return w, h, true
	case "VP8X":
		w := int(uint32(data[24])|uint32(data[25])<<8|uint32(data[26])<<16) + 1
		h := int(uint32(data[27])|uint32(data[28])<<8|uint32(data[29])<<16) + 1
		return w, h, true
	default:
		return 0, 0, false
	}
}

func validateSVGContent(data []byte) error {
	if !utf8.Valid(data) {
		return fmt.Errorf("site favicon SVG must be valid UTF-8")
	}

	text := strings.TrimSpace(string(data))
	lower := strings.ToLower(text)
	if !strings.Contains(lower, "<svg") || !strings.Contains(lower, "</svg>") && !strings.Contains(lower, "/>") {
		return fmt.Errorf("site favicon is not a valid SVG document")
	}

	if strings.Contains(lower, "<script") ||
		strings.Contains(lower, "javascript:") ||
		strings.Contains(lower, "<foreignobject") ||
		svgEventAttrPattern.MatchString(text) {
		return fmt.Errorf("site favicon SVG contains disallowed active content")
	}

	return nil
}
