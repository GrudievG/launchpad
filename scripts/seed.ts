// `pnpm db:seed` — idempotent seed for local dev and preview branches.
// Refuses to run in production or without an explicit SEED_ALLOWED=1.
// Creates the seed user and org "Acme" (slug `acme`, via createOrganization)
// only when they are missing.

const SEED_USER = {
  email: "seed@launchpad.local",
  name: "Seed User",
  emailVerified: true,
} as const;

const SEED_ORG = { name: "Acme", slug: "acme" } as const;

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
  const { organization, user } = await import("../src/server/db/schema");
  const { createOrganization } = await import("../src/server/org/create");
  const { eq } = await import("drizzle-orm");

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

    const [existing] = await db
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.slug, SEED_ORG.slug))
      .limit(1);
    if (existing) {
      console.log(`db:seed: org ${SEED_ORG.slug} already exists`);
    } else {
      const [seedUser] = await db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.email, SEED_USER.email))
        .limit(1);
      await createOrganization(seedUser.id, SEED_ORG);
      console.log(`db:seed: created org ${SEED_ORG.slug}`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("db:seed: failed", error);
  process.exit(1);
});
