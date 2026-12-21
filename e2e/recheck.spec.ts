import { expect, test } from "@playwright/test";
import { createBoard, createUser, uniq } from "./helpers/fixtures";
import { signInViaOutbox } from "./helpers/session";

test('MOD-EC-01 / MOD-EC-02: a "[[fake:timeout]]" post shows Awaiting approval to its author, the Inngest dev re-check publishes it, and a reload shows it on the board', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const board = await createBoard([{ title: "Existing idea" }]);
  const email = `slow-${uniq()}@example.com`;
  await createUser(email, "Rita Recheck");
  const title = `Offline mode [[fake:timeout]] ${uniq()}`;

  await page.goto(`/login?returnTo=/${board.slug}`);
  await signInViaOutbox(page, email);
  await page.getByRole("textbox", { name: "Share an idea" }).click();
  await page.getByRole("textbox", { name: "Title" }).fill(title);
  await page.getByRole("button", { name: "Post idea" }).click();

  // MOD-EC-01: the classifier timed out → pending, shown to the author.
  await expect(page).toHaveURL(new RegExp(`/${board.slug}/p/[^/]+$`));
  await expect(page.getByText("Awaiting approval").first()).toBeVisible();
  await expect(
    page.getByText(
      `Only you and the ${board.orgName} team can see this post.`,
      {
        exact: false,
      },
    ),
  ).toBeVisible();

  // MOD-EC-02: the dev server's re-check finds it clean and publishes it.
  await expect(async () => {
    await page.goto(`/${board.slug}`);
    await expect(page.getByRole("link", { name: title })).toBeVisible({
      timeout: 1_000,
    });
  }).toPass({ timeout: 60_000, intervals: [1_000] });

  await page.getByRole("link", { name: title }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: title }),
  ).toBeVisible();
  await expect(page.getByText("Awaiting approval")).toHaveCount(0);
});
