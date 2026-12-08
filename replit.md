# IPT One Telecoms website

## Running on Replit
- Stack: React 19, TypeScript, React Router, and Vite. Keep the imported structure.
- Click Run to start the `Start application` workflow (`npm run dev`).
- Vite serves on `0.0.0.0:5000`; Replit maps it to external port 5000, so the development preview URL includes `:5000`.
- Install the existing dependencies with `npm ci` when setting up a fresh checkout.
- Build the static site with `npm run build`; output is written to `dist/`.

## External services
- The site and referral API require `DATABASE_URL`, `SESSION_SECRET` and `ADMIN_EMAIL`; `INITIAL_ADMIN_PASSWORD` is used to create the first administrator account. The imported README's Gemini API key instructions are from the original template; current application code does not use Gemini.
- Styling uses the existing Tailwind CDN script in `index.html`.
- Public website submissions (orders, enquiries, coverage checks, partner referrals and affiliate sign-ups) are recorded in the admin-only `/admin/submissions` log. When SMTP is configured, website submissions and order notices are sent to the administrator-managed recipient list; customer order confirmations are sent separately. Without SMTP, existing Formspree-backed and order-form fallbacks remain in place. Recipient addresses and SMTP credentials are encrypted in PostgreSQL. Passwords and bank details are filtered from the log. The default recipient is `admin@iptone.co.za`; `ORDER_SALES_EMAIL` can override it. Hosted PBX enquiries were owner-verified to arrive at that inbox with one clearly labeled test on 2026-11-22. Use only approved controlled tests.
- Existing Google Analytics and externally hosted content are preserved.

## Referral partner portal
- Sign-in and account creation must remain app-managed email/password accounts in PostgreSQL; do not introduce an external authentication provider. Affiliates register at `/sign-up`; the referral dashboard is at `/referral/dashboard`.
- API access is default-deny: only health/session checks, sign-in and registration, referral visit tracking, and public form/order submission endpoints are unauthenticated. Admin API routes require the configured administrator; all other API routes require a signed-in account. Keep same-origin checks on write requests, per-IP throttles on public submissions, and do not add CORS headers without an explicit requirement.
- `ADMIN_EMAIL` identifies the only administrator. The first admin account is bootstrapped from `INITIAL_ADMIN_PASSWORD`; public sign-up cannot claim the administrator address.
- Affiliate welcome and reusable HTML email templates are managed in the admin dashboard. SMTP and submission recipient addresses can be configured by an administrator there; SMTP credentials and addresses are encrypted in PostgreSQL using a key derived from `SESSION_SECRET`. Keep that secret stable. The `SMTP_URL` Replit Secret remains available as a fallback. Without SMTP configuration, account creation still works and the dashboard reports that the email was not sent.
- Order email templates are managed separately in the admin dashboard and preview with sample data before saving. They send one message to sales and one confirmation to the customer's submitted email address when SMTP is configured. The order email template table is defined in `db/migrations/20261124_order_email_templates.sql`; use the normal database schema publish flow for production.
- Contact and service enquiries are captured in `form_submissions` before the existing SMTP/Formspree forwarding step so admins can recover them when delivery is delayed or fails. These enquiry copies are admin-only, automatically deleted after 90 days, and can be deleted earlier by an admin in `/admin/submissions`; order and affiliate sign-up records keep their separate existing retention behavior. Never capture credentials or bank details. Re-publish to apply the table schema to production.
- New affiliate profiles remain paused until approved. Administrators can set an affiliate password in profile management or generate a one-time reset link to share out of band; links expire after 30 minutes.
- Referral profiles, click/enquiry events, commission records and encrypted bank details are stored in the Replit PostgreSQL database. Admins can save a percentage rate per affiliate and calculate new commission entries from a commissionable ZAR sale amount; the sale amount and rate are snapshotted on each calculated entry. Manual commission adjustments remain available with pending, approved and paid states. This feature does not initiate bank transfers.
- Every accepted order creates a customer application reference and a link that expires after three weekdays in South Africa (Monday–Friday; public holidays are not excluded). Customers can reopen the link before submitting; a successful submission locks the application. The link token is carried in the URL fragment, stored only as a hash, and must be paired with the order reference. Application details and uploaded PDF/JPG/PNG files are encrypted with AES-256-GCM using `SESSION_SECRET`; keep that secret stable. Records remain until an administrator deletes them from `/admin/customer-applications`, which also deletes attached documents. Keep customer application APIs rate-limited and private, and do not put application tokens or personal details in analytics or submission logs.
- Referral codes are shared as `/?ref=IPT-CODE`. Clicks are counted once per browser session; successful contact/agent form submissions with a stored referral are counted as enquiries.
- Payout account details and admin-entered SMTP credentials are encrypted with AES-256-GCM using keys derived from `SESSION_SECRET`. Keep that secret stable: rotating it makes previously stored bank details and SMTP credentials unreadable. Payout details are only returned to the signed-in referral owner or the allowlisted administrator; SMTP passwords are never returned to the UI.
- Development schema is in the Replit database. Replit-managed production schema changes are applied through Publish; do not add startup-time DDL or a custom production migration.

## Verification
- Check the production build and the running Replit preview after configuration changes.
- React Router uses browser paths; any future static hosting must serve `index.html` for application routes.
- The Express API and Vite development server share port 5000 via `npm run dev`; production serves the built frontend and API with `npm start`.
