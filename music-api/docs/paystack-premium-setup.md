# Paystack Premium — prepaid monthly and annual passes

Paystack is an additional provider for the same Premium entitlement. Users pay upfront for one month or one year. There are no automatic debits or recurring subscription plans in this integration. Prices remain unset, and checkout defaults to disabled.

## Install

From ~/Ai-journey:

```bash
python3 ~/Downloads/install-paystack-premium.py
cd salemx-mobile
npx tsc --noEmit
```

No new native dependency is added. The previous Google Play billing module still requires its original Android build setup.

## Backend migration and deployment

Run in the backend environment with DATABASE_URL set to the API database:

```bash
cd music-api
go run ./cmd/paystack-premium-migrate
```

The earlier Premium migration 0054 must also be installed. Deploy the updated Go backend to Render. Do not run this against an unrelated database.

## Paystack merchant configuration

Create/activate the merchant account for your business in a Paystack-supported country. The currencies and payment channels available depend on your merchant account and the customer's country. This integration does not assume all African countries support every channel and does not convert currencies automatically.

Set these environment variables on Render:

```text
PAYSTACK_SECRET_KEY=<private Paystack test key first>
PAYSTACK_PREMIUM_CURRENCY=NGN
PAYSTACK_PREMIUM_MONTHLY_AMOUNT=<chosen price in smallest currency unit>
PAYSTACK_PREMIUM_ANNUAL_AMOUNT=<chosen price in smallest currency unit>
PAYSTACK_PREMIUM_CALLBACK_URL=https://salemx.onrender.com/premium
PAYSTACK_PREMIUM_ENABLED=false
```

Amounts are positive integers in the smallest currency unit. For NGN, 100 kobo = ₦1. For illustration only, ₦2,000 would be 200000; no price is preselected by the patch. These prices are separate from Google Play prices. Use a currency supported by your merchant account.

No Paystack secret key belongs in the app, website JavaScript, repository, or chat. Checkout uses Paystack's hosted page; Salemx never collects card details.

Set your Paystack webhook URL to:

```text
https://salemx.onrender.com/api/v1/premium/paystack/webhook
```

Replace the hostname with your actual API hostname if different. The callback must use HTTPS and reach the new /premium page. Use test-mode keys and webhook settings first. After all amounts and URLs are set, enable PAYSTACK_PREMIUM_ENABLED=true for testing. Move to a live key only after testing and merchant activation. Test-mode payments are excluded from live-mode access.

## Where users pay

### Website, including users of the Google Play app

After backend deployment, open:

```text
https://salemx.onrender.com/premium
```

The hosted page lets the user sign in, see prices, choose a pass, visit Paystack checkout, and verify payment. Users must sign in to the same Salemx account they use in the app. There is a Set or reset my password action for email sign-in setup. Password resets depend on your existing email-delivery configuration.

Successful payments also activate Premium in the app after foregrounding or Refresh status. You can add a link to this page on your public website without modifying its existing frontend. No Play-app external checkout link is added by this patch.

### Direct-distribution Android build

For a separately distributed APK, configure this build-time variable:

```text
EXPO_PUBLIC_APP_DISTRIBUTION=direct
```

The Premium screen then shows Paystack's monthly/annual pass buttons and I have paid · Verify payment. It opens hosted checkout in the browser and stores the pending reference per account. Do not set this variable in your Google Play build. This flag does not implement a Google Play alternative-billing program or region eligibility check.

### Google Play build

Leave EXPO_PUBLIC_APP_DISTRIBUTION unset or set it to play. Google Play remains the in-app checkout provider. Premium already purchased on the website is recognized in the app. Applicable external-payment programs require their own enrollment and integrations; this patch does not enable those programs.

## What activates access

A redirect, client claim, or unsigned callback cannot activate Premium. The backend checks Paystack's transaction API, the server-created reference, owner, amount, currency, payment status, and test/live mode. Webhooks are authenticated with HMAC-SHA512. Only the recorded owner can verify a payment.

Monthly/yearly access starts at the verified payment time. Early renewal adds another period after existing prepaid access. Month-end and leap-year dates are clamped to valid calendar dates. Duplicate callbacks do not add another period.

Processed refunds invalidate the affected pass and recalculate remaining paid periods. An opened dispute suspends the affected pass; a resolved dispute needs merchant review before restoring access. Pending/failed payments do not grant access. The app shares the existing Premium refresh behavior: on startup, foregrounding and every five minutes while active.

Google Play Premium holders are blocked from starting a new Paystack purchase through this page to reduce accidental double subscriptions. The backend uses the longest valid entitlement if both providers already have paid access. Paystack users can buy a manual renewal through Paystack.

## Test checklist

- Unset prices: checkout unavailable.
- Test payment: correct amount/currency activates Premium on the same account.
- Pending/failed payment: no activation.
- Refresh and repeated verify/webhooks: no duplicate extension.
- Different Salemx account: cannot claim the payment.
- Early renewal: extends existing access without automatic debit.
- Refund/dispute: affected access removed and remaining valid purchases recalculated.
- Live key: test purchases do not grant live access.
- Native Premium screen: Paystack hidden in a default/Play build, visible in a direct build.
- Homepage: sponsored ads hidden for active Paystack Premium.

Mocked gateway tests pass; a real Paystack test-mode transaction and externally delivered webhook must still be tested in your deployed environment. The launch benefit remains hiding Home sponsored ads. Offline downloads and exclusive content are not implemented by this patch.
