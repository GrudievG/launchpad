import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createBoard } from "./helpers/fixtures";

async function violations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  return violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    nodes: v.nodes.map((n) => n.target.join(" ")),
  }));
}

test("a11y: board and post page have no axe violations", async ({ page }) => {
  const board = await createBoard([
    {
      title: "Dark mode",
      body: "Easier on the eyes **at night**.",
      comments: [
        { body: "Same here, please." },
        { body: "On the roadmap for spring.", official: true },
      ],
    },
    { title: "CSV export", status: "planned" },
    { title: "Slack alerts", status: "shipped" },
  ]);

  await page.goto(`/${board.slug}`);
  await expect(page.getByRole("link", { name: "Dark mode" })).toBeVisible();
  expect(await violations(page)).toEqual([]);

  await page.getByRole("link", { name: "Dark mode" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Dark mode" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Sign in to comment" }),
  ).toBeVisible();
  expect(await violations(page)).toEqual([]);
});
