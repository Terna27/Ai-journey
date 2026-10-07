# Compact Android builds

## Direct-download APK

Run: npx eas-cli@latest build --platform android --profile small-apk

This creates a standalone release APK for arm64-v8a phones. It enables R8 code shrinking, resource shrinking, JavaScript bundle compression and compressed native libraries. It does not require Metro after installation. It does not support 32-bit-only Android phones or x86/x86_64 emulators. Native library compression reduces download size but can increase installation work and extracted storage.

The existing development, preview and production profiles remain available. Only the new profiles enable shrinking. WebRTC JNI entry points are preserved in the ProGuard rules.

## Google Play

Run: npx eas-cli@latest build --platform android --profile store-small

This creates an AAB with the existing architecture support. Google Play delivers device-specific APKs; the AAB file size is not the user's download size. Measure delivered size with Play Console or bundletool after building.

## Environment and authentication

The small-apk profile uses the EAS preview environment; store-small uses production. Ensure EXPO_PUBLIC_API_URL and EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID are available at build time in the chosen environment or uploaded configuration. The API must be reachable from the phone. A localhost API URL cannot reach your computer from a physical phone.

Use the existing EAS signing credentials. Confirm the release signing certificate SHA-1 is registered for the Android Google OAuth client for com.salemx.music; a debug certificate alone may not cover release sign-in.

## Measure and verify

After downloading the APK, run (replace the path with its actual filename):

    python3 - ~/Downloads/salemx-small.apk <<'PY'
    import sys, zipfile
    from pathlib import Path
    from collections import defaultdict
    path = Path(sys.argv[1])
    size = path.stat().st_size
    print(f'APK: {size / 1_000_000:.2f} MB ({size / 1024**2:.2f} MiB)')
    print('Below 50 MB:', size < 50_000_000)
    totals = defaultdict(int)
    with zipfile.ZipFile(path) as archive:
        for item in archive.infolist():
            parts = item.filename.split('/')
            group = '/'.join(parts[:2]) if parts[0] == 'lib' else parts[0]
            totals[group] += item.compress_size
    for group, count in sorted(totals.items(), key=lambda item: -item[1])[:15]:
        print(f'{count / 1_000_000:8.2f} MB  {group}')
    PY

Test cold startup without Metro, email and Google sign-in, music playback, seeking, podcasts, Go Live hosting/listening, artwork and videos. R8/native changes require these release-device checks.

Only configuration was verified here. No APK was built or analyzed, and the under-50-MB target has not yet been confirmed. The supplied assets total about 0.5 MB; further asset compression is unlikely to materially change the result.

These profiles pass overrides to the existing Gradle configuration. If you regenerate Android with prebuild, retain the WebRTC keep rules and recheck the generated Gradle property's names.
