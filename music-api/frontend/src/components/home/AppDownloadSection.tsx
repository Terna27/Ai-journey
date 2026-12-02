import { useState } from "react";
import { APP_DOWNLOAD_URL, APP_UNIVERSAL_DOWNLOAD_URL } from "../../lib/api";

export default function AppDownloadSection() {
  const [showQrModal, setShowQrModal] = useState(false);
  const [copied, setCopied] = useState(false);

  const downloadUrl =
    APP_DOWNLOAD_URL.startsWith("http://") || APP_DOWNLOAD_URL.startsWith("https://")
      ? APP_DOWNLOAD_URL
      : typeof window !== "undefined"
        ? `${window.location.origin}${APP_DOWNLOAD_URL.startsWith("/") ? "" : "/"}${APP_DOWNLOAD_URL}`
        : APP_DOWNLOAD_URL;

  function handleCopyLink() {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(downloadUrl).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      });
    }
  }

  return (
    <section className="section app-download-section" id="download-app" aria-labelledby="app-download-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">MOBILE APP</p>
          <h3 id="app-download-title">Download Salem-X Mobile</h3>
        </div>
      </div>

      <div className="app-download-banner">
        <div className="app-download-banner-glow" aria-hidden="true" />

        <div className="app-download-grid">
          <div className="app-download-info">
            <div className="app-download-badges">
              <span className="app-platform-badge">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                  <path d="M17.523 15.3414c-.5511 0-.9993-.4486-.9993-.9997s.4482-.9993.9993-.9993c.551 0 .9993.4482.9993.9993.0001.5511-.4483.9997-.9993.9997m-11.046 0c-.5511 0-.9993-.4486-.9993-.9997s.4482-.9993.9993-.9993c.5511 0 .9993.4482.9993.9993 0 .5511-.4482.9997-.9993.9997m11.4045-6.02l1.9973-3.4592a.416.416 0 0 0-.1521-.5676.416.416 0 0 0-.5676.1521l-2.0223 3.503C15.5802 8.4116 13.8407 8.125 12 8.125s-3.5802.2866-5.1368.8247L4.8409 5.4467a.4161.4161 0 0 0-.5676-.1521.4157.4157 0 0 0-.1521.5676l1.9973 3.4592C2.6889 11.1867.3432 14.6589 0 18.825h24c-.3432-4.1661-2.6889-7.6383-6.1185-9.5036" />
                </svg>
                salemx-mobile arm64 APK
              </span>
              <span className="app-version-badge">v1.0.3 (Build 7) · arm64 · 30.11 MB</span>
            </div>

            <h2>Salem-X Mobile: Listen, stream &amp; connect on the go</h2>
            <p className="app-download-desc">
              Download and install the official <strong>Salem-X Mobile</strong> app (<code>salemx-mobile</code>).
              Enjoy offline listening, follow your favorite artists, create reels, join live broadcasts, and take your music library everywhere.
            </p>

            <div className="app-download-features">
              <div className="app-feature-pill">
                <span className="app-feature-icon">📲</span>
                <span>Direct Android Install</span>
              </div>
              <div className="app-feature-pill">
                <span className="app-feature-icon">🎧</span>
                <span>Background &amp; Offline Audio</span>
              </div>
              <div className="app-feature-pill">
                <span className="app-feature-icon">🎙️</span>
                <span>Live Audio Rooms &amp; Reels</span>
              </div>
            </div>

            <div className="app-download-actions">
              <a
                href={APP_DOWNLOAD_URL}
                download="salemx-mobile-v1.0.3-arm64-release.apk"
                className="app-download-primary-btn"
                id="home-download-apk-btn"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>Download Salem-X Mobile (arm64)</span>
                <span className="app-btn-meta">v1.0.3 · 30.11 MB</span>
              </a>

              <a
                href={APP_UNIVERSAL_DOWNLOAD_URL}
                download="salemx-mobile-v1.0.2-release.apk"
                className="app-download-secondary-btn"
                id="home-download-universal-apk-btn"
                title="Compatibility download for older 32-bit or non-arm64 Android devices"
              >
                <span>Compatibility: Universal APK (v1.0.2 · 166.81 MB)</span>
              </a>

              <button
                type="button"
                className="app-download-secondary-btn"
                onClick={() => setShowQrModal(true)}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="3" width="7" height="7" />
                  <rect x="14" y="3" width="7" height="7" />
                  <rect x="14" y="14" width="7" height="7" />
                  <rect x="3" y="14" width="7" height="7" />
                </svg>
                <span>Scan QR Code</span>
              </button>

              <button
                type="button"
                className="app-download-ghost-btn"
                onClick={handleCopyLink}
                title="Copy direct download link"
              >
                {copied ? "✓ Copied Link" : "Copy Link"}
              </button>
            </div>

            <p className="app-download-compat-note">
              Recommended for modern Android phones: <strong>v1.0.3 arm64 (30.11 MB)</strong>. Need wider legacy hardware support? Use the{" "}
              <a href={APP_UNIVERSAL_DOWNLOAD_URL} download="salemx-mobile-v1.0.2-release.apk">
                Universal APK compatibility download (v1.0.2, 166.81 MB)
              </a>.
            </p>

            <div className="app-install-guide">
              <span className="app-install-guide-title">How to Install Salem-X Mobile:</span>
              <ol className="app-install-steps">
                <li>Download <strong>salemx-mobile-v1.0.3-arm64-release.apk</strong> (arm64, 30.11 MB) directly to your phone.</li>
                <li>Tap the downloaded file in your browser or <strong>Downloads</strong> folder.</li>
                <li>When prompted by Android, toggle <em>&quot;Allow from this source&quot;</em>.</li>
                <li>Tap <strong>Install</strong>, then open Salem-X Mobile to access your music!</li>
              </ol>
            </div>
          </div>

          <div className="app-download-qr-card">
            <div className="app-qr-wrapper">
              <img
                src="/apk-qr.png"
                alt="Scan to download Salem-X Mobile"
                className="app-qr-image"
              />
            </div>
            <div className="app-qr-caption">
              <strong>Scan to install on phone</strong>
              <p>Point your mobile camera at this QR code to download salemx-mobile directly.</p>
            </div>
          </div>
        </div>
      </div>

      {showQrModal && (
        <div className="app-modal-backdrop" onClick={() => setShowQrModal(false)}>
          <div className="app-modal-card" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="app-modal-close"
              aria-label="Close modal"
              onClick={() => setShowQrModal(false)}
            >
              ✕
            </button>
            <h3>Scan to Download Salem-X Mobile</h3>
            <p>Scan with your phone&apos;s camera to download <strong>v1.0.3 (arm64 · 30.11 MB)</strong> directly to your device.</p>
            <div className="app-modal-qr-box">
              <img
                src="/apk-qr.png"
                alt="Salem-X Mobile APK QR Code"
                className="app-modal-qr-image"
              />
            </div>
            <div className="app-modal-actions">
              <a
                href={APP_DOWNLOAD_URL}
                download="salemx-mobile-v1.0.3-arm64-release.apk"
                className="primary-button"
                style={{ textDecoration: "none" }}
              >
                📥 Download arm64 APK (v1.0.3 · 30.11 MB)
              </a>
              <a
                href={APP_UNIVERSAL_DOWNLOAD_URL}
                download="salemx-mobile-v1.0.2-release.apk"
                className="secondary-button"
                style={{ textDecoration: "none" }}
              >
                Compatibility: Universal APK (v1.0.2 · 166.81 MB)
              </a>
              <button
                type="button"
                className="secondary-button"
                onClick={handleCopyLink}
              >
                {copied ? "✓ Copied" : "Copy Download Link"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
