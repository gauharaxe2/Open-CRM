import { ensureSeed } from "../lib/store";

async function main() {
  const summary = await ensureSeed();
  console.log(
    `Open-CRM seed ready: ${summary.users} users, ${summary.workspaces} workspaces, ${summary.contacts} contacts, ${summary.deals} deals.`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
