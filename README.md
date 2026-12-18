# Open-CRM

Multi-workspace CRM for Axe's Era Enterprises. Each business gets its own pipeline, contacts, tasks, team, and WhatsApp follow-up. Pakistan and international teams use the same product, with their own currency.

This phase does not use a database and does not charge anyone. Records live in `data/store.json`. Pricing and a hosted database can be added later without changing the screens.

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
- A developer platform admin is created on startup when `DEVELOPER_ADMIN_EMAIL` and `DEVELOPER_ADMIN_PASSWORD` are set. Keep that password in `.env`. Do not commit it.
- Delete `data/store.json` and run `npm run seed` to restore the demo data.
