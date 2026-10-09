import { useState } from "react";

export default function AppDownloadSection() {
  const [showQrModal, setShowQrModal] = useState(false);
  const [copied, setCopied] = useState(false);

  const downloadUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/salemx.apk`
      : "/salemx.apk";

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
          <p className="eyebrow">MOBILE EXPERIENCE</p>
          <h3 id="app-download-title">Get Salem-X on your phone</h3>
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
                Android APK
              </span>
              <span className="app-version-badge">v1.0.0 • Standalone Build</span>
            </div>

            <h2>Listen, connect, and stream on the go</h2>
            <p className="app-download-desc">
              Download the official Salem-X mobile app for Android. Enjoy seamless music streaming,
              follow your favorite creators, host or join live audio rooms, and keep your playlists within reach.
            </p>

            <div className="app-download-features">
              <div className="app-feature-pill">
                <span className="app-feature-icon">⚡</span>
                <span>Instant Android Installation</span>
              </div>
              <div className="app-feature-pill">
                <span className="app-feature-icon">🎧</span>
                <span>Background & Offline Play</span>
              </div>
              <div className="app-feature-pill">
                <span className="app-feature-icon">🎙️</span>
                <span>Live Audio Broadcasts</span>
              </div>
            </div>

            <div className="app-download-actions">
              <a
                href="/salemx.apk"
                download="salemx.apk"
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
                <span>Download Salem-X APK</span>
                <span className="app-btn-meta">Direct Download</span>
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

            <div className="app-install-guide">
              <span className="app-install-guide-title">Quick Install Guide:</span>
              <ol className="app-install-steps">
                <li>Download the APK file to your device.</li>
                <li>Tap the notification or open the APK from your <strong>Downloads</strong>.</li>
                <li>If prompted, enable <em>&quot;Install unknown apps&quot;</em> in Android Settings.</li>
                <li>Open Salem-X, sign in, and enjoy your music!</li>
              </ol>
            </div>
          </div>

          <div className="app-download-qr-card">
            <div className="app-qr-wrapper">
              <img
                src="/apk-qr.png"
                alt="Scan to download Salem-X mobile app"
                className="app-qr-image"
              />
            </div>
            <div className="app-qr-caption">
              <strong>Scan to install on phone</strong>
              <p>Point your mobile camera at this QR code to download directly.</p>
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
            <h3>Scan to Download Salem-X</h3>
            <p>Scan with your Android phone&apos;s camera or QR code scanner to download the APK directly.</p>
            <div className="app-modal-qr-box">
              <img
                src="/apk-qr.png"
                alt="Salem-X Mobile APK QR Code"
                className="app-modal-qr-image"
              />
            </div>
            <div className="app-modal-actions">
              <a
                href="/salemx.apk"
                download="salemx.apk"
                className="primary-button"
                style={{ textDecoration: "none" }}
              >
                📥 Direct Download APK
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
