# Open-CRM

Multi-workspace CRM for Pakistan and international teams. Each business gets its own pipeline, contacts, tasks, team, and WhatsApp follow-up, with PKR, USD, GBP, or AED.

The live app is at https://open-crm-nine-phi.vercel.app.

## Architecture

- Next.js 16, React 19, Tailwind 4, and TypeScript.
- Email/password sessions signed with `SESSION_SECRET`. Roles are `OWNER`, `ADMIN`, `MANAGER`, and `AGENT`. The platform admin uses `/admin`.
- Records live in Google Cloud Firestore when Firebase Admin credentials are set: project `open-crm-axe`, database `opencrm` in `me-central1`. Collections match the CRM records (`users`, `workspaces`, `contacts`, and the rest). Writes use document updates and a revision check so concurrent workspace requests do not overwrite each other.
- If Firebase is not configured, the app falls back to the private Vercel Blob object `opencrm/store.json`, then to `data/store.json` locally. The fallback keeps a backup copy and refuses to replace a populated store with an empty snapshot.
- Client Firestore access stays closed. The server uses the Admin SDK.

## Plans and billing

Workspaces choose Personal ($25/month), Business ($50/month), or Industrial ($100/month). Every workspace gets a 7-day free trial. After that, the monthly fee is paid on Safepay hosted checkout and settles to the Safepay merchant account. Card details, Apple Pay, and Google Pay are handled on Safepay.

| Plan | Seats | Contacts | Active deals | Custom fields | WhatsApp templates |
| --- | --- | --- | --- | --- | --- |
| Personal | 1 | 500 | 50 | 5 | 8 |
| Business | 8 | 5,000 | 500 | 20 | 30 |
| Industrial | 25 | 25,000 | 2,500 | 50 | 100 |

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
- Safepay needs `SAFEPAY_SECRET_KEY`, `SAFEPAY_WEBHOOK_SECRET`, and `SAFEPAY_ENV` (`sandbox` or `production`). `SAFEPAY_API_KEY` is the public key. Register `https://your-domain/api/billing/safepay/webhook` in the Safepay dashboard under Developers → Endpoints, and subscribe to `payment.succeeded`, `payment.failed`, and the `subscription.*` events.
- Firestore needs `FIREBASE_SERVICE_ACCOUNT_JSON`, or `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`. Optional: `FIRESTORE_DATABASE_ID` (default `opencrm`).
- On Vercel, set `BLOB_READ_WRITE_TOKEN` if Firestore is not configured yet.
- Password reset email uses `RESEND_API_KEY` or SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`). If no provider is set, a platform admin can issue a one-time reset link from `/admin`.
- `OPENAI_API_KEY` is optional. Follow-up drafts fall back to built-in English, Urdu, and Roman Urdu copy.
- A developer platform admin is created on startup when `DEVELOPER_ADMIN_EMAIL` and `DEVELOPER_ADMIN_PASSWORD` are set. Keep that password in the host environment.

## Deploy

Deploy the GitHub repo on Vercel. Set the production environment variables above, including `SESSION_SECRET`. After Firebase credentials are added, the first server start copies any existing Blob or local store into Firestore if the `opencrm` database is still empty.

## Notes

- Delete `data/store.json` to start from an empty local store. The developer admin is created again on the next start when the environment variables are set.
- Keep merchant keys, Firebase private keys, and `SESSION_SECRET` out of git.
