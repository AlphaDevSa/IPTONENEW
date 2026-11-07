# IPT One Telecoms website

## Running on Replit
- Stack: React 19, TypeScript, React Router, and Vite. Keep the imported structure.
- Click Run to start the `Start application` workflow (`npm run dev`).
- Vite serves on `0.0.0.0:5000` and accepts Replit's proxied preview host.
- Install the existing dependencies with `npm ci` when setting up a fresh checkout.
- Build the static site with `npm run build`; output is written to `dist/`.

## External services
- No secrets are required to render the current website. The imported README's Gemini API key instructions are from the original template; current application code does not use Gemini.
- Styling uses the existing Tailwind CDN script in `index.html`.
- Forms use the existing Formspree endpoint in `config.ts`. Confirm delivery with the service owner before relying on live enquiries; setup verification does not submit customer forms.
- Existing Google Analytics and externally hosted content are preserved.

## Referral partner portal
- Sign-in and account creation use the Replit-managed Clerk app. Partners create their own accounts at `/sign-up`; the referral dashboard is at `/referral/dashboard`.
- The verified `info@iptone.co.za` account is the only administrator, configured by the shared `ADMIN_EMAIL` environment variable. That account can open `/admin/affiliate-dashboard`.
- Referral profiles, click/enquiry events, commission records and encrypted bank details are stored in the Replit PostgreSQL database. New commission entries are manual ZAR amounts with pending, approved and paid states; this feature does not initiate bank transfers.
- Referral codes are shared as `/?ref=IPT-CODE`. Clicks are counted once per browser session; successful contact/agent form submissions with a stored referral are counted as enquiries.
- Payout account details are encrypted with AES-256-GCM using a key derived from `SESSION_SECRET`. Keep that secret stable: rotating it makes previously stored bank details unreadable. Account details are only returned to the signed-in referral owner or the allowlisted administrator.
- Development schema is in the Replit database. Replit-managed production schema changes are applied through Publish; do not add startup-time DDL or a custom production migration.

## Verification
- Check the production build and the running Replit preview after configuration changes.
- React Router uses browser paths; any future static hosting must serve `index.html` for application routes.
- The Express API and Vite development server share port 5000 via `npm run dev`; production serves the built frontend and API with `npm start`.
