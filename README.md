# Open-CRM

Multi-workspace CRM. Each business gets its own pipeline, contacts, tasks, team, and WhatsApp follow-up. Pakistan and international teams use the same product, with their own currency.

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
- A developer platform admin is created on startup when `DEVELOPER_ADMIN_EMAIL` and `DEVELOPER_ADMIN_PASSWORD` are set. Keep that password in `.env` or in the host's environment. Do not commit it. On Vercel, set both variables in the project environment. If the app directory cannot be written, the store file is kept in the system temp directory for that instance.
- Delete `data/store.json` to start from an empty store. The developer admin is created again on the next start when the environment variables are set.
