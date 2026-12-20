import { expect, test } from "@playwright/test";
import { waitForMagicLink } from "./helpers/outbox";

test("AUTH-AC-06 + ORG-AC-01/02/04 smoke: sign in, create org, admin, public board, sign out", async ({
  page,
}) => {
  const n = Date.now();
  const email = `smoke-${n}@example.com`;
  const slug = `smoke-${n}`;

  await page.goto("/login?returnTo=/orgs/new");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: /email/i }).first().click();
  await expect(
    page.getByText(`Check your email for a sign-in link to ${email}`),
  ).toBeVisible();

  await page.goto(await waitForMagicLink(email));
  await expect(page).toHaveURL(/\/orgs\/new$/);

  await page.getByLabel("Organization name").fill(`Smoke ${n}`);
  await page.getByLabel("Address").fill(slug);
  await page.getByRole("button", { name: "Create organization" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/${slug}$`));

  await page.goto(`/${slug}`);
  await expect(page.getByText("No ideas yet")).toBeVisible();
  await expect(page.getByText("Powered by Launchpad")).toBeVisible();

  await page.goto(`/admin/${slug}`);
  await page.getByRole("button", { name: email }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();

  // The redirect is streamed (ADR-0012), so assert on the URL, not a status.
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login/);
});
