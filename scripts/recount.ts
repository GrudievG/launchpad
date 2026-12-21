// `pnpm recount -- --org <slug>` — repairs drifted posts.vote_count of one
// org from the votes table (VOTE-AC-11). Idempotent. Loads the full app env,
// like db:seed:
//   pnpm exec tsx --env-file=.env.local scripts/recount.ts --org acme

export {};

function usage(): never {
  console.error("usage: recount --org <slug>");
  process.exit(1);
}

function orgSlugArg(argv: string[]): string {
  const i = argv.indexOf("--org");
  const slug = i === -1 ? undefined : argv[i + 1];
  if (!slug || slug.startsWith("--")) usage();
  return slug;
}

async function main(): Promise<void> {
  const slug = orgSlugArg(process.argv.slice(2));

  // Imported after argument parsing so `--help`-style misuse never loads env.
  const { db, pool } = await import("../src/server/db/client");
  const { organization } = await import("../src/server/db/schema");
  const { asOrgId } = await import("../src/server/db/tenant");
  const { recount } = await import("../src/server/votes/recount");
  const { eq } = await import("drizzle-orm");

  try {
    const [org] = await db
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.slug, slug))
      .limit(1);
    if (!org) {
      console.error(`recount: no org with slug ${slug}`);
      process.exitCode = 1;
      return;
    }
    const fixed = await recount(asOrgId(org.id));
    console.log(`recount: ${slug}: ${fixed} post(s) fixed`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("recount: failed", error);
  process.exit(1);
});
