# DW KHAN TOURNAMENT

Player web app + admin panel + Express API + PostgreSQL schema.

## Features in this starter build
- Username/password registration and login; optional phone field.
- Player and admin roles.
- Separate deposit and winning wallets.
- Tournament listing and joining; Bermuda Survival, Clash Squad, Lone Wolf, and One-vs-One.
- Manual deposit requests for admin review.
- Withdrawal requests require UPI ID and ₹50–₹2,000. Winning-wallet funds are reserved immediately; rejection refunds them.
- Admin can create tournaments, review requests, and enter player prize results.
- Match and wallet request history endpoint.
- Health endpoint at `/api/health`.

## Deploy
1. Create a PostgreSQL database.
2. Run `database/schema.sql` against it.
3. Copy `.env.example` to `.env` and set `DATABASE_URL` and a long random `JWT_SECRET`.
4. Install and run: `npm install && npm start`.
5. Deploy this Node app to a Node hosting service with persistent environment variables and HTTPS.

## Create the first admin
Register a normal account through the app, then run this SQL once using your database console:
```sql
UPDATE users SET role='admin' WHERE username='YOUR_USERNAME';
```
Change the placeholder to the username you registered.

## Important setup before real-money use
- Configure a real PhonePe/UPI QR and payment verification process; this starter only records manual deposit requests and does not process payments.
- Admin manually pays approved withdrawals outside the app.
- Google OAuth is not wired yet; username/password login is implemented.
- Add operational security review, backups, rate limiting, audit logging, and legal/compliance review before public launch.
- Never publish `.env` or secrets in GitHub.
