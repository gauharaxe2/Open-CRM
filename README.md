# AI CRM SPACE

Multi-workspace CRM for Pakistan and international teams. Each business gets its own pipeline, contacts, tasks, team, and WhatsApp follow-up, with PKR, USD, GBP, or AED.

The live app is at https://open-crm-nine-phi.vercel.app.

On Chrome, Edge, and Android, AI CRM SPACE can be installed from the browser. After the app is installable, the address bar shows an install icon. iPhone and iPad use Share → Add to Home Screen.

## Architecture

- Next.js 16, React 19, Tailwind 4, and TypeScript.
- Email/password sessions signed with `SESSION_SECRET`, plus Google sign-in when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. Roles are `OWNER`, `ADMIN`, `MANAGER`, and `AGENT`. The platform admin uses `/admin`.
- Records live in Google Cloud Firestore when Firebase Admin credentials are set: project `open-crm-axe`, database `opencrm` in `me-central1`. Collections match the CRM records (`users`, `workspaces`, `contacts`, and the rest). Writes use document updates and a revision check so concurrent workspace requests do not overwrite each other.
- If Firebase is not configured, the app falls back to the private Vercel Blob object `opencrm/store.json`, then to `data/store.json` locally. The fallback keeps a backup copy and refuses to replace a populated store with an empty snapshot.
- Client Firestore access stays closed. The server uses the Admin SDK.

## Plans and billing

Workspaces choose one of nine packages in three categories. Every workspace gets a 7-day free trial. After that, the monthly fee is paid on Safepay hosted checkout and settles to the Safepay merchant account. Card details, Apple Pay, and Google Pay are handled on Safepay.

| Package | Price | Seats | Contacts | Active deals | Custom fields | WhatsApp templates |
| --- | --- | --- | --- | --- | --- | --- |
| Personal Starter | $20 | 1 | 500 | 50 | 5 | 8 |
| Personal Plus | $35 | 2 | 1,500 | 150 | 10 | 15 |
| Personal Pro | $50 | 3 | 3,000 | 300 | 15 | 25 |
| Business Core | $75 | 6 | 6,000 | 600 | 20 | 40 |
| Business Growth | $100 | 12 | 15,000 | 1,500 | 30 | 60 |
| Business Scale | $125 | 20 | 30,000 | 3,000 | 40 | 80 |
| Industrial Pro | $150 | 35 | 60,000 | 6,000 | 60 | 120 |
| Industrial Enterprise | $185 | 60 | 120,000 | 12,000 | 80 | 200 |
| Industrial Ultimate | $230 | Unlimited | Unlimited | Unlimited | Unlimited | Unlimited |

Legacy plan IDs `PERSONAL`, `BUSINESS`, and `INDUSTRIAL` map to Personal Starter, Business Core, and Industrial Pro.

Plan caps are enforced on the API. `/settings/plans` shows usage meters, upgrade and downgrade, cancellation, and invoice history from Safepay webhooks.

## Run

```bash
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:3000/login

Sign in with an account you created, or create a workspace from the signup page.

## Environment

See `.env.example` for every variable.

- `SESSION_SECRET` is required in production (`NODE_ENV=production` or `VERCEL_ENV=production`). Local development can omit it.
- Google sign-in uses `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. In Google Cloud Console, add the authorized redirect URI `{APP_URL}/api/auth/google/callback`. A first-time Google user finishes workspace setup on `/signup`. An existing email is linked and signed in.
- Safepay needs `SAFEPAY_SECRET_KEY`, `SAFEPAY_WEBHOOK_SECRET`, and `SAFEPAY_ENV` (`sandbox` or `production`). `SAFEPAY_API_KEY` is the public key. Register `https://your-domain/api/billing/safepay/webhook` in the Safepay dashboard under Developers → Endpoints, and subscribe to `payment.succeeded`, `payment.failed`, and the `subscription.*` events.
- Firestore needs `FIREBASE_SERVICE_ACCOUNT_JSON`, or `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`. Optional: `FIRESTORE_DATABASE_ID` (default `opencrm`).
- On Vercel, set `BLOB_READ_WRITE_TOKEN` if Firestore is not configured yet.
- Password reset email uses `RESEND_API_KEY` or SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`). If no provider is set, a platform admin can issue a one-time reset link from `/admin`.
- `OPENAI_API_KEY` is optional. Follow-up drafts and the AI sales agent fall back to a knowledge-base matcher and built-in English, Urdu, and Roman Urdu copy.
- Inbox webhooks: `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `META_APP_SECRET`. Point WhatsApp at `/api/webhooks/whatsapp` and Messenger/Instagram at `/api/webhooks/meta`. The inbox simulator works before those tokens are set.
- Each workspace can embed website chat with the script or iframe shown on `/inbox`.
- Phase 2B adds `/automations`, `/quotes`, public `/quote/[token]` e-sign and pay, deal coach scores, and stale-lead radar. Inbound hooks use `/api/public/hooks/[slug]` with `x-opencrm-key`.
- A developer platform admin is created on startup when `DEVELOPER_ADMIN_EMAIL` and `DEVELOPER_ADMIN_PASSWORD` are set. Keep that password in the host environment.

## Deploy

Deploy the GitHub repo on Vercel. Set the production environment variables above, including `SESSION_SECRET`. After Firebase credentials are added, the first server start copies any existing Blob or local store into Firestore if the `opencrm` database is still empty.

## Notes

- Delete `data/store.json` to start from an empty local store. The developer admin is created again on the next start when the environment variables are set.
- Keep merchant keys, Firebase private keys, and `SESSION_SECRET` out of git.
