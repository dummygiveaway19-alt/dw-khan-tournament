# Build status — 28 Dec 2026

This package combines the latest GameX UI refresh with the full-stack Express/PostgreSQL API source.

## Included
- Responsive dark gaming UI
- Username/password player registration and login
- Admin role bootstrap from environment variables
- Tournament listing and joining
- Deposit requests with admin approval before wallet credit
- Winning-wallet withdrawal requests with UPI ID, ₹50–₹2,000 limits, immediate reservation, and refund on rejection
- Admin request review and tournament creation/status/results API endpoints
- Transaction history and separate deposit/winning wallet balances

## Not complete / not connected
- PhonePe/UPI payment gateway is not integrated; deposit requests are manually verified by admin.
- No Google OAuth.
- The UI does not yet expose leaderboard, full player management, or admin result-entry screens even though a results API exists.
- Room credentials must be restricted to joined participants before production use.
- This is not a hosted backend or an APK. GitHub Pages alone cannot run the Node.js API.

## Before real-money launch
Configure PostgreSQL, a strong JWT secret, unique admin credentials, HTTPS, backups, rate limiting, audit logs, participant-only room access, and legal/payment compliance. Test all payment and wallet flows in a non-production environment first.
