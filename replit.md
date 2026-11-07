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

## Verification
- Check the production build and the running Replit preview after configuration changes.
- React Router uses browser paths; any future static hosting must serve `index.html` for application routes.
