import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  activityOf,
  createBoard,
  createUser,
  setPostStatus,
  uniq,
} from "./helpers/fixtures";
import { requestMagicLink, signInViaOutbox } from "./helpers/session";

/** The board row (li) of the post titled `title`. */
const rowOf = (page: Page, title: string) =>
  page
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: title }) });

/** Resolves once the next Server Action POST (e.g. the vote) has answered. */
const actionDone = (page: Page) =>
  page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      r.request().headers()["next-action"] !== undefined,
  );

/**
 * Waits until this vote button is the real control: while the viewer
 * streams in, VoteControl renders it aria-busy and aria-disabled (design D2).
 */
const voteReady = async (vote: Locator) => {
  await expect(vote).not.toHaveAttribute("aria-busy", "true");
  await expect(vote).not.toHaveAttribute("aria-disabled", "true");
};

const voteOn = (page: Page, title: string) =>
  page.getByRole("button", { name: new RegExp(`^Upvote ${title}, `) });

test("POST-AC-04 / VOTE-AC-01 / COMMENT-AC-02: a new magic-link user posts (entering their name), votes on another post, comments, and sees counts update", async ({
  page,
}) => {
  const board = await createBoard([{ title: "Existing idea" }]);
  const email = `new-${uniq()}@example.com`;

  await page.goto(`/login?returnTo=/${board.slug}`);
  await signInViaOutbox(page, email);
  await expect(page).toHaveURL(new RegExp(`/${board.slug}$`));

  // POST-AC-04: post, entering the name (new users have none).
  await page.getByRole("textbox", { name: "Share an idea" }).click();
  await page.getByRole("textbox", { name: "Title" }).fill("Keyboard shortcuts");
  await page
    .getByRole("textbox", { name: "Details" })
    .fill("J and K to move between ideas.");
  await page
    .getByRole("textbox", { name: "Your name on the board" })
    .fill("Maya Chen");
  await page.getByRole("button", { name: "Post idea" }).click();
  await expect(page).toHaveURL(new RegExp(`/${board.slug}/p/[^/]+$`));
  await expect(
    page.getByRole("heading", { level: 1, name: "Keyboard shortcuts" }),
  ).toBeVisible();
  await expect(page.getByRole("article").getByText("Maya Chen")).toBeVisible();
  // The author's own vote comes with the post (VOTE-AC-04).
  const own = voteOn(page, "Keyboard shortcuts");
  await expect(own).toHaveAttribute("aria-pressed", "true");
  await expect(own).toHaveAccessibleName("Upvote Keyboard shortcuts, 1 vote");

  // VOTE-AC-01: vote on another post; the count moves at once and sticks.
  await page.getByRole("link", { name: "← All ideas" }).click();
  await expect(page).toHaveURL(new RegExp(`/${board.slug}$`));
  const vote = voteOn(page, "Existing idea");
  await voteReady(vote);
  await expect(vote).toHaveAccessibleName("Upvote Existing idea, 1 vote");
  const saved = actionDone(page);
  await vote.click();
  await expect(vote).toHaveAttribute("aria-pressed", "true");
  await expect(vote).toHaveAccessibleName("Upvote Existing idea, 2 votes");
  await saved;
  await page.reload();
  await expect(voteOn(page, "Existing idea")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(voteOn(page, "Existing idea")).toHaveAccessibleName(
    "Upvote Existing idea, 2 votes",
  );

  // COMMENT-AC-02: comment; the post page and the board row count it.
  await rowOf(page, "Existing idea")
    .getByRole("link", { name: "Existing idea" })
    .click();
  await expect(
    page.getByRole("heading", { level: 2, name: "Comments 0" }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Add a comment" })
    .fill("We need this for our team.");
  await page.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(page.getByText("We need this for our team.")).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "Comments 1" }),
  ).toBeVisible();

  await page.getByRole("link", { name: "← All ideas" }).click();
  await expect(rowOf(page, "Existing idea")).toContainText("Comments:1");

  expect(await activityOf(board.slug, email)).toEqual({ posts: 1, votes: 2 });
});

test('VOTE-AC-03 / VOTE-EC-09: the post\'s status is set to shipped in the DB after page load → clicking vote rolls back and shows the "Voting is closed for this idea" toast', async ({
  page,
}) => {
  const board = await createBoard([{ title: "Export to CSV" }]);
  const email = `voter-${uniq()}@example.com`;
  await createUser(email, "Sam Voter");

  await page.goto(`/login?returnTo=/${board.slug}`);
  await signInViaOutbox(page, email);
  const vote = voteOn(page, "Export to CSV");
  await voteReady(vote);
  await expect(vote).toHaveAttribute("aria-pressed", "false");
  await expect(vote).not.toHaveAttribute("aria-disabled", "true");

  // The status changes while the board is open (VOTE-EC-09).
  await setPostStatus(board.slug, board.posts[0].publicId, "shipped");

  await vote.click();
  await expect(page.getByText("Voting is closed for this idea")).toBeVisible();
  await expect(
    page.getByText("Its status just changed to Shipped."),
  ).toBeVisible();
  await expect(vote).toHaveAttribute("aria-pressed", "false");
  await expect(vote).toHaveAccessibleName(/, 1 vote$/);
  expect(await activityOf(board.slug, email)).toEqual({ posts: 0, votes: 0 });
});

test('VOTE-AC-10: signed-out vote click → /login?returnTo=…; after sign-in, no vote is applied and no "Vote added" toast appears', async ({
  page,
}) => {
  const board = await createBoard([{ title: "Dark mode" }]);
  const email = `visitor-${uniq()}@example.com`;
  await createUser(email, "Vic Visitor");

  await page.goto(`/${board.slug}?sort=new`);
  await voteReady(voteOn(page, "Dark mode"));
  await voteOn(page, "Dark mode").click();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/login" &&
      url.searchParams.get("returnTo") === `/${board.slug}?sort=new`,
  );

  await page.goto(await requestMagicLink(page, email));
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === `/${board.slug}` &&
      url.searchParams.get("sort") === "new",
  );
  const vote = voteOn(page, "Dark mode");
  await voteReady(vote);
  await expect(vote).toHaveAttribute("aria-pressed", "false");
  await expect(vote).toHaveAccessibleName("Upvote Dark mode, 1 vote");
  // Let any (wrong) auto-apply settle before asserting its absence.
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Vote added")).toHaveCount(0);
  await expect(vote).toHaveAttribute("aria-pressed", "false");
  expect(await activityOf(board.slug, email)).toEqual({ posts: 0, votes: 0 });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test('reduced motion: on the board, voting with reducedMotion "reduce" shows aria-pressed=true and the filled state', async ({
    page,
  }) => {
    const board = await createBoard([{ title: "Slack alerts" }]);
    const email = `calm-${uniq()}@example.com`;
    await createUser(email, "Cal Calm");

    await page.goto(`/login?returnTo=/${board.slug}`);
    await signInViaOutbox(page, email);
    const vote = voteOn(page, "Slack alerts");
    await voteReady(vote);
    await vote.click();
    await expect(vote).toHaveAttribute("aria-pressed", "true");
    await expect(vote).toHaveAttribute("data-voted", "true");
    await expect(vote).toHaveAccessibleName("Upvote Slack alerts, 2 votes");

    // Under reduce the fill layer's transition is instant (globals.css sets
    // 1ms; the default is --dur-slow), and it is at full height at once.
    const fill = vote.locator("[data-vote-fill]");
    const durations = await fill.evaluate((el) =>
      getComputedStyle(el)
        .transitionDuration.split(",")
        .map((d) => parseFloat(d) * (d.trim().endsWith("ms") ? 0.001 : 1)),
    );
    expect(Math.max(...durations)).toBeLessThanOrEqual(0.001);
    const [fillHeight, buttonHeight] = await Promise.all([
      fill.evaluate((el) => el.getBoundingClientRect().height),
      vote.evaluate((el) => el.getBoundingClientRect().height),
    ]);
    expect(fillHeight).toBeGreaterThanOrEqual(buttonHeight - 2);
  });
});
