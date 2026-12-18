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

## Demo accounts

| View | Email | Password |
| --- | --- | --- |
| Multan Prime Properties (PKR, real estate) | owner@multanprime.pk | Demo123! |
| Apex Digital Solutions (USD, agency) | owner@apexdigital.io | Demo123! |
| Platform admin | admin@opencrm.app | Admin123! |

The login page also has one-click buttons for those three views. Set `DISABLE_DEMO_LOGIN=true` before a public launch.

## Notes

- `OPENAI_API_KEY` is optional. Follow-up drafts fall back to built-in English, Urdu, and Roman Urdu copy.
- Set `SESSION_SECRET` before a public launch. See `.env.example`.
- A developer platform admin is created on startup when `DEVELOPER_ADMIN_EMAIL` and `DEVELOPER_ADMIN_PASSWORD` are set. Keep that password in `.env`. Do not commit it.
- Delete `data/store.json` and run `npm run seed` to restore the demo data.
