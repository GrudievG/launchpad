import { expect, test, type Locator } from "@playwright/test";

const voteIn = (cell: Locator) =>
  cell.getByRole("button", { name: /^Upvote / });

test.describe("primitives on /design", () => {
  test("VOTE-AC-09: VoteButton is focusable, toggles with Enter and Space, exposes aria-pressed and the label", async ({
    page,
  }) => {
    await page.goto("/design");
    const vote = voteIn(page.getByTestId("vote-default-md"));

    await expect(vote).toHaveAttribute("aria-pressed", "false");
    await expect(vote).toHaveAccessibleName(
      "Upvote Dark mode for the dashboard, 41 votes",
    );

    await vote.focus();
    await expect(vote).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(vote).toHaveAttribute("aria-pressed", "true");
    await expect(vote).toHaveAccessibleName(
      "Upvote Dark mode for the dashboard, 42 votes",
    );

    await page.keyboard.press("Space");
    await expect(vote).toHaveAttribute("aria-pressed", "false");
    await expect(vote).toHaveAccessibleName(
      "Upvote Dark mode for the dashboard, 41 votes",
    );

    // In the tab order: Tab moves on to the large one next to it.
    await page.keyboard.press("Tab");
    await expect(voteIn(page.getByTestId("vote-default-lg"))).toBeFocused();
  });

  test("VOTE-AC-09: a disabled VoteButton stays focusable, does not toggle and describes why", async ({
    page,
  }) => {
    await page.goto("/design");
    const vote = voteIn(page.getByTestId("vote-closed-md"));

    await expect(vote).toHaveAttribute("aria-disabled", "true");
    await expect(vote).toHaveAccessibleDescription(
      "Voting is closed for this idea",
    );
    await vote.focus();
    await expect(vote).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(vote).toHaveAttribute("aria-pressed", "false");
    await expect(vote).toHaveAccessibleName(
      "Upvote Dark mode for the dashboard, 41 votes",
    );
    // Keyboard focus also shows the tooltip.
    await expect(page.getByRole("tooltip")).toHaveText(
      "Voting is closed for this idea",
    );
  });

  test("VOTE-EC-04: the user's vote on a closed post stays pressed and filled, locked", async ({
    page,
  }) => {
    await page.goto("/design");
    const vote = voteIn(page.getByTestId("vote-voted-closed-md"));
    await expect(vote).toHaveAttribute("aria-pressed", "true");
    await expect(vote).toHaveAttribute("aria-disabled", "true");
    await expect(vote).toHaveAttribute("data-voted", "true");
    await expect(vote).toHaveAccessibleDescription(
      "Voting is closed for this idea",
    );
    await vote.click({ force: true });
    await expect(vote).toHaveAttribute("aria-pressed", "true");
    await expect(vote).toHaveAccessibleName(
      "Upvote Dark mode for the dashboard, 42 votes",
    );
  });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test('reduced motion: with reducedMotion "reduce", toggling still sets aria-pressed=true and the filled state', async ({
      page,
    }) => {
      await page.goto("/design");
      const vote = voteIn(page.getByTestId("vote-default-lg"));

      await vote.click();
      await expect(vote).toHaveAttribute("aria-pressed", "true");
      await expect(vote).toHaveAttribute("data-voted", "true");

      // The fill layer is at full height right away (no 320ms rise).
      const fill = vote.locator("[data-vote-fill]");
      const [fillHeight, buttonHeight] = await Promise.all([
        fill.evaluate((el) => el.getBoundingClientRect().height),
        vote.evaluate((el) => el.getBoundingClientRect().height),
      ]);
      expect(fillHeight).toBeGreaterThanOrEqual(buttonHeight - 2);
      await expect(vote).toHaveAccessibleName(
        "Upvote Dark mode for the dashboard, 42 votes",
      );
    });
  });

  test("VOTE-AC-03: the failing vote reverts and shows the error toast", async ({
    page,
  }) => {
    await page.goto("/design");
    const vote = voteIn(page.getByTestId("vote-error-md"));

    await vote.click();
    await expect(vote).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("Couldn't save your vote")).toBeVisible();
    await expect(vote).toHaveAttribute("aria-pressed", "false");
    await expect(vote).toHaveClass(/is-error/);
  });
});
