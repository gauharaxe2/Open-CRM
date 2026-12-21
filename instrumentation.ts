export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const building = process.env.NEXT_PHASE === "phase-production-build";
    const production = process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
    if (production && !building && !process.env.SESSION_SECRET?.trim()) {
      throw new Error(
        "SESSION_SECRET is missing. Set a long random SESSION_SECRET in the production environment before serving requests.",
      );
    }
    const { ensureSeed } = await import("./lib/store");
    await ensureSeed();
  }
}
