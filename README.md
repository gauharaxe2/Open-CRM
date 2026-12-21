# Open-CRM

Multi-workspace CRM. Each business gets its own pipeline, contacts, tasks, team, and WhatsApp follow-up. Pakistan and international teams use the same product, with their own currency.

Records live in `data/store.json`. Workspaces choose Personal ($25/month), Business ($50/month), or Industrial ($100/month). Every workspace gets a 7-day free trial. A payment method can be saved as the card brand, expiry, and last four digits. The full card number is not stored, and no charge is taken until a payment processor is connected.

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
