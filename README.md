# Open-CRM

Multi-workspace CRM for Axe's Era Enterprises. Each business gets its own pipeline, contacts, tasks, team, and WhatsApp follow-up. Pakistan and international teams use the same product, with their own currency.

The app still keeps its records in `data/store.json` and does not charge anyone. A separate Firebase project, `open-crm-axe`, holds an empty Cloud Firestore database named `opencrm` in `me-central1` (Doha). Google has no Dubai or Pakistan region, so Doha is the nearest location to the UAE. Client access is closed. Pricing can be added later without changing the screens.

## Run

```bash
npm install
npm run seed
npm run dev
```

Open http://localhost:3000/login

Sign in with an account you created, or create a workspace from the signup page.

## Notes

- `OPENAI_API_KEY` is optional. Follow-up drafts fall back to built-in English, Urdu, and Roman Urdu copy.
- Set `SESSION_SECRET` before a public launch. See `.env.example`.
- Delete `data/store.json` and run `npm run seed` to restore the demo data.
