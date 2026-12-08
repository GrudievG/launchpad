// `pnpm db:seed` — idempotent seed for local dev and preview branches.
// Refuses to run in production or without an explicit SEED_ALLOWED=1.
// Org "Acme" (via createOrganization) is added in Task 12.

const SEED_USER = {
  email: "seed@launchpad.local",
  name: "Seed User",
  emailVerified: true,
} as const;

function refuse(reason: string): never {
  console.error(`db:seed: refusing to run — ${reason}`);
  process.exit(1);
}

async function main(): Promise<void> {
  if (process.env.VERCEL_ENV === "production")
    refuse("VERCEL_ENV is production");
  if (process.env.SEED_ALLOWED !== "1") refuse("SEED_ALLOWED is not 1");

  // Imported after the guard so a refused run never touches env or the DB.
  const { db, pool } = await import("../src/server/db/client");
  const { user } = await import("../src/server/db/schema");

  try {
    const inserted = await db
      .insert(user)
      .values(SEED_USER)
      .onConflictDoNothing({ target: user.email })
      .returning({ id: user.id });
    console.log(
      inserted.length > 0
        ? `db:seed: created user ${SEED_USER.email}`
        : `db:seed: user ${SEED_USER.email} already exists`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("db:seed: failed", error);
  process.exit(1);
});
