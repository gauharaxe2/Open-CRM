# Open-CRM

Multi-workspace CRM. Each business gets its own pipeline, contacts, tasks, team, and WhatsApp follow-up. Pakistan and international teams use the same product, with their own currency.

Records live in `data/store.json`. Workspaces choose Personal ($25/month), Business ($50/month), or Industrial ($100/month). Every workspace gets a 7-day free trial. After that, the monthly fee is paid on Safepay checkout and settles to the Safepay merchant account. Card details are entered on Safepay.
The app still keeps its records in `data/store.json` and does not charge anyone. A separate Firebase project, `open-crm-axe`, holds an empty Cloud Firestore database named `opencrm` in `me-central1` (Doha). Google has no Dubai or Pakistan region, so Doha is the nearest location to the UAE. Client access is closed. Pricing can be added later without changing the screens.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:3000/login

Sign in with an account you created, or create a workspace from the signup page.

## Notes

- `OPENAI_API_KEY` is optional. Follow-up drafts fall back to built-in English, Urdu, and Roman Urdu copy.
- Set `SESSION_SECRET` before a public launch. See `.env.example`.
- Safepay needs `SAFEPAY_SECRET_KEY`, `SAFEPAY_WEBHOOK_SECRET`, and `SAFEPAY_ENV` (`sandbox` or `production`). `SAFEPAY_API_KEY` is the public key and is stored with the other merchant keys. Register `https://your-domain/api/billing/safepay/webhook` in the Safepay dashboard under Developers → Endpoints, and subscribe to the subscription events. Keep the keys in the host environment. Do not commit them.
- A developer platform admin is created on startup when `DEVELOPER_ADMIN_EMAIL` and `DEVELOPER_ADMIN_PASSWORD` are set. Keep that password in `.env` or in the host's environment. Do not commit it. On Vercel, set both variables in the project environment. On Vercel, workspace records are kept in the private Blob store when `BLOB_READ_WRITE_TOKEN` is set, so sign-in works across instances. Locally, if the app directory cannot be written, the store file is kept in the system temp directory.
- Delete `data/store.json` to start from an empty store. The developer admin is created again on the next start when the environment variables are set.
