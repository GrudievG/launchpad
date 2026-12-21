// `pnpm db:seed` — idempotent seed for local dev and preview branches.
// Refuses to run in production or without an explicit SEED_ALLOWED=1.
// Creates the seed user and org "Acme" (slug `acme`, via createOrganization)
// only when they are missing, then Acme's board content (M1.2): a few end
// users, 8 posts across statuses with votes and comments, one official
// reply and one held post by the seed user.
//
// Board content goes through the domain functions (createPost, setVote,
// createComment), so counters, subscriptions, profiles and moderation check
// rows are what the app itself would write. Every write is idempotent: posts
// and comments carry fixed idempotency keys, votes set a desired state, and
// a post's status is set last, after its votes and comments. A second run
// adds nothing.

const SEED_USER = {
  email: "seed@launchpad.local",
  name: "Seed User",
  emailVerified: true,
} as const;

const SEED_ORG = { name: "Acme", slug: "acme" } as const;

/** End users of the Acme board (their names are shown on posts/comments). */
const PEOPLE = {
  seed: SEED_USER,
  maya: {
    email: "maya@launchpad.local",
    name: "Maya Chen",
    emailVerified: true,
  },
  sam: {
    email: "sam@launchpad.local",
    name: "Sam Okafor",
    emailVerified: true,
  },
  lena: {
    email: "lena@launchpad.local",
    name: "Lena Ivanova",
    emailVerified: true,
  },
  diego: {
    email: "diego@launchpad.local",
    name: "Diego Ruiz",
    emailVerified: true,
  },
} as const;
type Person = keyof typeof PEOPLE;

type SeedStatus =
  "open" | "under_review" | "planned" | "in_progress" | "shipped" | "closed";

type SeedComment = {
  key: string;
  by: Person;
  body: string;
  official?: boolean;
};

type SeedPost = {
  /** Fixed idempotency key (per author): a re-run finds the same post. */
  key: string;
  by: Person;
  title: string;
  body: string;
  status: SeedStatus;
  voters: Person[];
  comments: SeedComment[];
  /** Held for review: the seed classifier flags it (POST-EC-04). */
  held?: boolean;
};

const POSTS: SeedPost[] = [
  {
    key: "0193f0a0-0000-7000-8000-000000000001",
    by: "maya",
    title: "Dark mode for the dashboard",
    body: "Most of our team works late. A dark theme would be **much** easier on the eyes.",
    status: "open",
    voters: ["sam", "lena", "diego", "seed"],
    comments: [
      {
        key: "0193f0a0-0000-7000-8000-000000000101",
        by: "sam",
        body: "Yes please — and follow the system setting by default.",
      },
      {
        key: "0193f0a0-0000-7000-8000-000000000102",
        by: "lena",
        body: "Same here. The white background at night is rough.",
      },
    ],
  },
  {
    key: "0193f0a0-0000-7000-8000-000000000002",
    by: "sam",
    title: "Export feedback to CSV",
    body: "We report to leadership monthly and need the raw ideas and vote counts in a spreadsheet.",
    status: "planned",
    voters: ["maya", "diego"],
    comments: [
      {
        key: "0193f0a0-0000-7000-8000-000000000103",
        by: "seed",
        body: "Thanks Sam! CSV export is planned for next month. It will include titles, statuses and vote counts.",
        official: true,
      },
      {
        key: "0193f0a0-0000-7000-8000-000000000104",
        by: "maya",
        body: "Could it include comment counts too?",
      },
    ],
  },
  {
    key: "0193f0a0-0000-7000-8000-000000000003",
    by: "lena",
    title: "Slack notifications for new ideas",
    body: "Post a message in a channel when someone shares a new idea.",
    status: "in_progress",
    voters: ["maya", "sam"],
    comments: [],
  },
  {
    key: "0193f0a0-0000-7000-8000-000000000004",
    by: "maya",
    title: "Keyboard shortcuts",
    body: "J and K to move between ideas, V to vote.",
    status: "under_review",
    voters: ["diego"],
    comments: [],
  },
  {
    key: "0193f0a0-0000-7000-8000-000000000005",
    by: "sam",
    title: "Public roadmap page",
    body: "Let customers see what is planned and in progress.",
    status: "shipped",
    voters: ["maya", "lena", "diego"],
    comments: [
      {
        key: "0193f0a0-0000-7000-8000-000000000105",
        by: "diego",
        body: "Love it, we already link to it from our help center.",
      },
    ],
  },
  {
    key: "0193f0a0-0000-7000-8000-000000000006",
    by: "lena",
    title: "Custom domain for the board",
    body: "Host the board on our own domain instead of the default address.",
    status: "open",
    voters: ["sam"],
    comments: [
      {
        key: "0193f0a0-0000-7000-8000-000000000106",
        by: "sam",
        body: "Would need HTTPS handled for us.",
      },
    ],
  },
  {
    key: "0193f0a0-0000-7000-8000-000000000007",
    by: "diego",
    title: "Weekly digest email",
    body: "One email a week with the top new ideas.",
    status: "closed",
    voters: [],
    comments: [],
  },
  {
    key: "0193f0a0-0000-7000-8000-000000000008",
    by: "seed",
    title: "Integrate with our internal tracker",
    body: "Sync ideas to the tracker our engineers use.",
    status: "open",
    voters: [],
    comments: [],
    held: true,
  },
];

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

    await seedBoard();
  } finally {
    await pool.end();
  }
}

/** Acme's board content; every step is a no-op when it already exists. */
async function seedBoard(): Promise<void> {
  const { db } = await import("../src/server/db/client");
  const { endUserProfiles, organization, user } =
    await import("../src/server/db/schema");
  const { asOrgId, tenant } = await import("../src/server/db/tenant");
  const { setClassifierForTests } =
    await import("../src/server/adapters/moderation");
  const { createPost } = await import("../src/server/posts/create");
  const { setVote } = await import("../src/server/votes/set-vote");
  const { createComment } = await import("../src/server/comments/create");
  const { recheckAttempt, applyRecheckResult, profileRecheck } =
    await import("../src/server/moderation/recheck");
  const { and, eq } = await import("drizzle-orm");
  type ClassifierResult =
    import("../src/server/adapters/moderation").ClassifierResult;

  // Scripted classifier: the seed never calls a real provider, and the
  // held post is flagged on every run (its text is fixed).
  const heldText = POSTS.filter((p) => p.held).map((p) => p.title);
  setClassifierForTests({
    async classify(text): Promise<ClassifierResult> {
      if (heldText.some((t) => text.includes(t)))
        return {
          flagged: true,
          categories: { spam: true },
          scores: { spam: 0.97 },
        };
      return { flagged: false, categories: {}, scores: {} };
    },
  });

  const [org] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(eq(organization.slug, SEED_ORG.slug))
    .limit(1);
  const orgId = asOrgId(org.id);
  const t = tenant(orgId);

  // People: created when missing (onConflictDoNothing by email).
  const actors = {} as Record<
    Person,
    { id: string; name: string; createdAt: Date }
  >;
  let newPeople = 0;
  for (const [handle, person] of Object.entries(PEOPLE) as [
    Person,
    (typeof PEOPLE)[Person],
  ][]) {
    const added = await db
      .insert(user)
      .values(person)
      .onConflictDoNothing({ target: user.email })
      .returning({ id: user.id });
    newPeople += added.length;
    const [row] = await db
      .select({ id: user.id, name: user.name, createdAt: user.createdAt })
      .from(user)
      .where(eq(user.email, person.email))
      .limit(1);
    actors[handle] = row;
  }

  let newPosts = 0;
  let newVotes = 0;
  let newComments = 0;
  for (const p of POSTS) {
    const r = await createPost(orgId, actors[p.by], {
      title: p.title,
      body: p.body,
      idempotencyKey: p.key,
    });
    if (r.created) newPosts += 1;
    // Votes and comments go in while the post is still `open`; its status
    // is set last, so a later run finds it set and skips this.
    if (r.post.status !== "open" || r.post.moderationState !== "published")
      continue;

    for (const voter of p.voters) {
      const v = await setVote(orgId, actors[voter], r.post.publicId, true);
      if (v.changed) newVotes += 1;
    }
    for (const c of p.comments) {
      const res = await createComment(
        orgId,
        actors[c.by],
        r.post.publicId,
        {
          body: c.body,
          idempotencyKey: c.key,
          official: c.official ?? false,
        },
        { isMember: c.by === "seed" },
      );
      if (res.created) newComments += 1;
    }
    if (p.status !== "open")
      await t.posts.update(r.post.id, {
        status: p.status,
        statusChangedAt: new Date(),
      });
  }

  // A new profile's name is checked by a re-check job (MOD-AC-12). The seed
  // runs that job's steps inline (offline, scripted classifier) instead of
  // sending events, for every Acme profile still pending — also those left
  // by an earlier run that crashed before this step.
  const pending = await db
    .select({
      id: endUserProfiles.id,
      name: user.name,
      updatedAt: user.updatedAt,
    })
    .from(endUserProfiles)
    .innerJoin(user, eq(user.id, endUserProfiles.userId))
    .where(
      and(
        eq(endUserProfiles.organizationId, orgId),
        eq(endUserProfiles.nameModerationState, "pending"),
      ),
    );
  let namesPublished = 0;
  for (const profile of pending) {
    const e = profileRecheck(orgId, profile.id, profile);
    const result = await recheckAttempt(e, 1);
    if (result === "error" || result === "skip") continue;
    const applied = await applyRecheckResult(e, result, 1);
    if (applied.published) namesPublished += 1;
  }

  console.log(
    `db:seed: board ${SEED_ORG.slug}: +${newPeople} people, +${newPosts} posts, ` +
      `+${newVotes} votes, +${newComments} comments, ` +
      `+${namesPublished} names published`,
  );
}

main().catch((error: unknown) => {
  console.error("db:seed: failed", error);
  process.exit(1);
});
