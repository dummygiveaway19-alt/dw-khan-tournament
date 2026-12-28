# DW KHAN TOURNAMENT — Full-stack source

A responsive esports tournament portal source package with a dark gaming interface, player registration/login, tournament listing/joining, separate deposit and winning wallets, deposit/withdrawal requests, and an admin console.

## Files
- `server.js` — Express API and static web server
- `public/index.html`, `public/style.css`, `public/app.js` — responsive web interface
- `schema.sql` — PostgreSQL schema
- `.env.example` — environment template
- `ANDROID_BUILD_GUIDE.md` — steps for creating a native Android shell after deployment

## Requirements
- Node.js 18 or newer
- PostgreSQL
- Node.js hosting (GitHub Pages alone cannot run this backend)

## Deploy
1. Create a PostgreSQL database and run `schema.sql`.
2. Set environment variables from `.env.example` on your Node.js host: `DATABASE_URL`, a strong random `JWT_SECRET` (32+ characters), and initial `ADMIN_USERNAME` / `ADMIN_PASSWORD`.
3. Run `npm install` then `npm start`.
4. Test registration, login, tournament APIs, and admin actions before inviting players.
5. Remove the bootstrap `ADMIN_PASSWORD` environment variable after confirming the first admin can log in.

## Wallet rules in this source
- Deposits require admin review before credit.
- Withdrawals are ₹50–₹2,000 and are reserved/deducted from winning wallet on request.
- Rejected withdrawals are refunded.
- Approved payout is manual outside the app; this is not a payment gateway.

## Important scope / launch checks
This is a source project, not a deployed live backend and not a compiled APK. Google OAuth is not configured. Admin result entry exists at API level but there is no complete result-entry UI. Room credentials are not exposed in the public tournament listing. Add participant-only room access, audit logs, rate limiting, backups, HTTPS, security review, and applicable legal/age/payment compliance before handling real money.

For Android packaging, follow `ANDROID_BUILD_GUIDE.md` after the HTTPS website is deployed. Android Studio, SDK, and signing credentials are required to produce a signed APK.

See `BUILD_STATUS.md` for the exact implemented scope and remaining work. This package is not a live deployment or compiled APK.
