import { expect, test, type Page } from "@playwright/test";
import {
  activityOf,
  banUser,
  createBoard,
  createUser,
  uniq,
} from "./helpers/fixtures";
import {
  requestMagicLink,
  signInViaOutbox,
  giveOwnClientIp,
} from "./helpers/session";

const draftKey = (slug: string) => `launchpad:draft:${slug}`;

/** The board's saved draft in this browser context, parsed (or null). */
async function storedDraft(page: Page, slug: string) {
  const raw = await page.evaluate(
    (key) => window.localStorage.getItem(key),
    draftKey(slug),
  );
  return raw === null
    ? null
    : (JSON.parse(raw) as {
        title: string;
        body: string;
        submitRequested: boolean;
      });
}

/**
 * Signed out on the board (with an optional `?query`): types an idea and
 * submits → sign-in page, whose returnTo is this exact board view.
 */
async function draftAndSubmitSignedOut(
  page: Page,
  slug: string,
  title: string,
  body: string,
  query = "",
) {
  await page.goto(`/${slug}${query}`);
  await page.getByRole("textbox", { name: "Share an idea" }).click();
  await page.getByRole("textbox", { name: "Title" }).fill(title);
  await page.getByRole("textbox", { name: "Details" }).fill(body);
  await expect(page.getByText("Draft saved in this browser")).toBeVisible();
  await page.getByRole("button", { name: "Sign in to post" }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/login" &&
      url.searchParams.get("returnTo") === `/${slug}${query}`,
  );
}

test("POST-AC-05 / POST-EC-18: signed-out draft → sign in (a new user without a name) → the composer opens with the draft and the name field → submit → post page; draft cleared", async ({
  page,
}) => {
  const board = await createBoard([]);
  const email = `drafter-${uniq()}@example.com`;

  await draftAndSubmitSignedOut(
    page,
    board.slug,
    "Recurring invoices",
    "Bill monthly without re-entering everything.",
    "?sort=new",
  );
  expect(await storedDraft(page, board.slug)).toMatchObject({
    title: "Recurring invoices",
    submitRequested: true,
  });

  await signInViaOutbox(page, email);
  // Back on the same board view, query included.
  await expect(page).toHaveURL(new RegExp(`/${board.slug}\\?sort=new$`));

  // POST-EC-18: no auto-submit without a name; the draft and the name field.
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue(
    "Recurring invoices",
  );
  await expect(page.getByRole("textbox", { name: "Details" })).toHaveValue(
    "Bill monthly without re-entering everything.",
  );
  const name = page.getByRole("textbox", { name: "Your name on the board" });
  await expect(name).toBeVisible();
  expect(await activityOf(board.slug, email)).toEqual({ posts: 0, votes: 0 });

  await name.fill("Ana Drafter");
  await page.getByRole("button", { name: "Post idea" }).click();
  await expect(page).toHaveURL(new RegExp(`/${board.slug}/p/[^/]+$`));
  await expect(
    page.getByRole("heading", { level: 1, name: "Recurring invoices" }),
  ).toBeVisible();
  expect(await storedDraft(page, board.slug)).toBeNull();
  expect(await activityOf(board.slug, email)).toEqual({ posts: 1, votes: 1 });
});

test("POST-EC-09: a draft in browser context A is absent in context B after signing in there; A still holds it", async ({
  browser,
}) => {
  const board = await createBoard([]);
  const email = `two-browsers-${uniq()}@example.com`;
  await createUser(email, "Bo Browsers");

  const a = await browser.newContext();
  const b = await browser.newContext();
  try {
    const pageA = await a.newPage();
    await draftAndSubmitSignedOut(
      pageA,
      board.slug,
      "Calendar sync",
      "Two-way sync with Google Calendar.",
    );
    const link = await requestMagicLink(pageA, email);

    // The magic link opens in B: signed in on the board, no draft there.
    await giveOwnClientIp(b);
    const pageB = await b.newPage();
    await pageB.goto(link);
    await expect(pageB).toHaveURL(new RegExp(`/${board.slug}$`));
    // Signed in: the user menu, not "Sign in".
    await expect(
      pageB.getByRole("button", { name: "Bo Browsers" }),
    ).toBeVisible();
    expect(await storedDraft(pageB, board.slug)).toBeNull();
    await expect(
      pageB.getByRole("textbox", { name: "Share an idea" }),
    ).toHaveValue("");
    await expect(
      pageB.getByText("Welcome back — posting your saved idea"),
    ).toHaveCount(0);

    // A still holds the draft, still marked for submit.
    expect(await storedDraft(pageA, board.slug)).toMatchObject({
      title: "Calendar sync",
      body: "Two-way sync with Google Calendar.",
      submitRequested: true,
    });
    expect(await activityOf(board.slug, email)).toEqual({
      posts: 0,
      votes: 0,
    });
  } finally {
    await a.close();
    await b.close();
  }
});

test("POST-EC-07: a banned user's signed-out draft is not auto-submitted after sign-in; the composer shows the ban and the draft stays in the browser", async ({
  page,
}) => {
  const board = await createBoard([{ title: "Existing idea" }]);
  const email = `banned-${uniq()}@example.com`;
  await createUser(email, "Ben Banned");
  await banUser(board.slug, email);

  await draftAndSubmitSignedOut(
    page,
    board.slug,
    "Spam idea",
    "This should never be posted.",
  );
  await signInViaOutbox(page, email);
  await expect(page).toHaveURL(new RegExp(`/${board.slug}$`));

  // State #6: the ban, the draft in the composer, no request made.
  await expect(
    page.getByText(
      `You can't post on the ${board.orgName} board. Your draft stays in this browser.`,
    ),
  ).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue(
    "Spam idea",
  );
  await expect(page.getByRole("button", { name: "Post idea" })).toBeDisabled();
  await expect(
    page.getByText("Welcome back — posting your saved idea"),
  ).toHaveCount(0);
  expect(await storedDraft(page, board.slug)).toMatchObject({
    title: "Spam idea",
    body: "This should never be posted.",
  });
  expect(await activityOf(board.slug, email)).toEqual({ posts: 0, votes: 0 });
});
