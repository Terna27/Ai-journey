# Salemx Premium — Google Play setup

This update adds monthly/annual subscription checkout, Google Play verification on the Go backend, restore purchases, subscription management, and account-bound Premium access. The launch benefit is hiding sponsored ads on Home. Offline downloads and exclusive releases are not implemented or advertised as included. Prices remain unset and sales remain disabled by default.

## Install and database

Save install-premium-subscriptions.py to Downloads and run from ~/Ai-journey:

```bash
python3 ~/Downloads/install-premium-subscriptions.py
cd salemx-mobile
npm install
npx tsc --noEmit
```

Commit/deploy the updated backend files to Render. Run the migration in the backend environment with DATABASE_URL set to the API database:

```bash
cd music-api
go run ./cmd/premium-migrate
```

The migration is additive and can be run again. Run it before enabling the updated API endpoints. Keep DATABASE_URL and Google credentials on the server.

## Google Play Console

1. Use the existing Android application package com.salemx.music. Complete the Play Console and merchant-account setup.
2. Create two subscription products: salemx_premium_monthly and salemx_premium_annual. Give each an auto-renewing base plan with the corresponding monthly or annual billing period.
3. Choose your actual prices and supported countries in Play Console. This patch supplies no price. The app obtains localized prices from Google Play.
4. Create a Google service account, enable the Android Publisher API, and grant that account the required subscription/purchase management access to this Play Console app. Store its JSON credentials in the server environment, not the app or repository.
5. Add license-test accounts and an internal testing release. Complete a sandbox purchase before enabling production sales. Confirm that the offer shown is the ordinary auto-renewing base plan, not an introductory offer; this launch does not implement special trial pricing.

## Render environment

Set these on the backend:

```text
GOOGLE_PLAY_PACKAGE_NAME=com.salemx.music
GOOGLE_PLAY_PREMIUM_MONTHLY_PRODUCT=salemx_premium_monthly
GOOGLE_PLAY_PREMIUM_ANNUAL_PRODUCT=salemx_premium_annual
GOOGLE_PLAY_SERVICE_ACCOUNT_JSON=<complete private service-account JSON>
PREMIUM_ACCOUNT_SECRET=<persistent random secret of at least 32 characters>
PREMIUM_BILLING_ENABLED=false
```

Generate the account secret once with `python3 -c 'import secrets; print(secrets.token_hex(32))'` and retain it securely. Changing it would break verification of purchases tied to the old identifier. Do not paste credentials into chat.

With sales disabled, no plan can be purchased through this app. To test purchases on the internal testing track, set PREMIUM_BILLING_ENABLED=true only after store products, prices, service-account access, and the new build are configured. Purchase results are verified by the server; the flag itself never grants Premium.

## New Android build required

The expo-iap native billing module cannot be added with Fast Refresh. The old build can still open Premium and display an unavailable-billing message safely.

Build an Android App Bundle using the existing production profile and upload it to Google Play internal testing:

```bash
cd ~/Ai-journey/salemx-mobile
npx eas-cli build --platform android --profile production
```

Install through the internal testing link with a license-test Google account. Build/export checks in this patch do not replace a real Google Play transaction test.

## Test before selling

- Open Menu → Premium and confirm prices/periods agree with Play Console.
- Purchase with a license-test account: pending payment must not activate Premium; an approved purchase must.
- Confirm sponsored MUSIC_AD, PLATFORM_AD and PODCAST_AD promotions disappear from Home while ordinary artist/podcast discovery remains.
- Reopen the app and restore purchases using the same Salemx account and Google account.
- Switch Salemx accounts: Premium must not transfer to the new account.
- Cancel through Manage or cancel in Google Play: paid access remains until expiry.
- Test expiry, refund/revocation, payment failure and grace-period handling.
- Confirm free accounts and missing/invalid purchase tokens cannot activate Premium.

The backend rechecks Google Play on every Premium status request. The foreground app refreshes at launch, on foregrounding, and every five minutes; real-time developer notification handling is not included. Network verification failures do not grant cached Premium access. Offline entitlements are not implemented.

## Launch boundaries

This implementation does not provide offline song downloads, exclusive content catalogs, iOS billing, free trials, subscription upgrades/downgrades, or a financial reporting dashboard. Adding these benefits requires separate work. Only enable sales when the current ad-free benefit and displayed terms represent the plan you intend to sell. Provide your support contact, privacy policy, and subscription terms through your store listing before publishing.

## Paystack option

Paystack prepaid monthly/annual passes are now supported separately. See paystack-premium-setup.md for merchant configuration, website checkout, shared access and direct-build options.
