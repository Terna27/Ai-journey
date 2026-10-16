# Connect Paystack and super-admin free ads

## Install and database

Run the Python installer from ~/Ai-journey. It preflights all files against the supplied current source, backs up replaced files, and makes no changes if unknown edits are found. It does not edit .env, commit, push or alter your hosted database.

Paste the complete contents of migrations/0062_super_admin_ad_exemption.up.sql into the Neon SQL editor for the branch/database used by the Render backend. Apply this BEFORE deploying the updated backend, because campaign queries require the new columns. The migration does not promote any user, waive existing campaigns or modify existing payment amounts. Do not reuse its number if a different migration 0062 has since been added.

Run Go tests and your existing frontend production build locally. These are build checks, not hosted-site verification. Then review your changes and deploy through your normal Git workflow. Pushing the production branch triggers Render production deployment.

## Render backend environment

On Render, open the service running the Go API and its Environment settings. Add:

PAYSTACK_SECRET_KEY = your Paystack TEST secret key beginning sk_test_
PAYSTACK_ADS_CURRENCY = NGN
PAYSTACK_ADS_CALLBACK_URL = https://salemx.com.ng/advertiser/campaigns

Enter the actual secret directly into Render; do not put it in frontend variables, source control or chat. The hosted redirect checkout needs no frontend public key. Save the environment and deploy/restart the backend. This does not enable Premium pricing or subscriptions; keep your existing PAYSTACK_PREMIUM_ENABLED setting unchanged until Premium is separately configured.

## Paystack dashboard

After deployment, open Paystack Settings → API Keys & Webhooks in TEST mode. Set the webhook URL to:

https://salemx.com.ng/api/v1/paystack/webhook

The shared route checks Paystack's HMAC signature and dispatches to the existing Premium and advertising handlers. Unknown payment references are ignored. Transient processing failures return an error so Paystack can retry. No extra webhook secret is required; Paystack signs with your secret key. The older dedicated webhook URLs remain available, but configure this shared route if using both Premium and ads on this merchant account.

The backend supplies each checkout's campaign-specific callback URL, such as https://salemx.com.ng/advertiser/campaigns/123. The callback is not proof of payment: server verification/webhooks reconcile the payment. Each order is reconciled idempotently.

## Hosted-site test

Sign in as a regular advertiser on https://salemx.com.ng. Create a small test campaign, upload its creative and open its details. Use its Pay button and Paystack's test payment details. After checkout, confirm the payment record and funding summary. Reopening the callback must not add a duplicate credit. Check the ads dashboard and confirm test transactions are not shown as live revenue. A paid campaign still needs approved creatives, approved campaign status, an active placement and valid dates before activation.

Sign in as the existing SUPER_ADMIN account and create a NEW campaign under that account's own advertiser profile, completing advertiser onboarding if necessary. The campaign is automatically marked Payment exempt — super admin. There is no Paystack checkout, no fake paid transaction and no revenue entry. Creative approval, campaign review, schedule and placement requirements still apply. Ordinary ADMIN accounts are not exempt. Sharing membership in another advertiser's account does not make its campaigns free. Existing paid or draft campaigns are unchanged; create a new campaign for this exemption.

This update does not create or promote a super-admin account. Verify your existing role privately with SELECT id,email,platform_role FROM users WHERE platform_role='SUPER_ADMIN'; in Neon if needed.

## Switch to real payments

After Paystack activates your business for live payments and the test succeeds, replace PAYSTACK_SECRET_KEY in the Render backend with its sk_live_ key and redeploy. Set the same webhook URL in Paystack's LIVE settings. Never use a real card for test-mode checks. Live funding excludes test/unknown-domain ledger entries; legacy payments without domain metadata are deliberately excluded until safely reconciled. Test transactions remain in billing history and are not real revenue.

## Behaviour and verification

The exemption is determined server-side from the current database role and advertiser ownership during campaign creation. Clients cannot set it. Each exemption and its granting actor/time is persisted with the campaign and recorded in audit_log in the same transaction. Audit failure rolls back creation. Existing exemptions remain attached to their campaigns if a creator is later demoted; demoted users cannot create further free campaigns.

Package checkout/funding uses the frozen plan snapshot price, and new package campaigns use the server's plan price. Future pricing edits do not change already-agreed campaign prices. Super-admin reference budgets stay visible but remaining payable amount is zero; no verified-paid amount is fabricated.

Checked: backend models/repositories/services/handlers/server compilation, database role/ownership/spoofing/demotion checks, audit rollback, test/live funding separation, funding-only moderation exemption, callback origin restrictions, frontend TypeScript and Vite bundling. The uploaded archive omitted web build configuration, lockfiles and the embedded Premium HTML; local frontend validation used a temporary minimal build configuration, and backend compile checks reused the prior embedded template only. Those validation-only files and dependency changes are not included in the installer. Real Paystack checkout and production delivery still require your Render configuration and hosted-site test.
