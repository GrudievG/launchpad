import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VoteButton } from "@/components/primitives/VoteButton";

const render = (props: Partial<Parameters<typeof VoteButton>[0]> = {}) =>
  renderToStaticMarkup(
    <VoteButton
      title="Dark mode"
      count={41}
      voted={false}
      size="md"
      onToggle={() => {}}
      {...props}
    />,
  );

describe("VoteButton", () => {
  it("VOTE-AC-09: while busy (viewer loading) it is aria-busy and aria-disabled, shows the count and no reason", () => {
    const html = render({ busy: true });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('aria-label="Upvote Dark mode, 41 votes"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).not.toContain("aria-describedby");
    expect(html).toContain("cursor-not-allowed");
  });

  it("VOTE-AC-09: a ready button is neither busy nor disabled", () => {
    const html = render();
    expect(html).not.toContain("aria-busy");
    expect(html).not.toContain("aria-disabled");
  });

  it("VOTE-AC-09: the fill layer has a stable selector", () => {
    expect(render()).toContain("data-vote-fill");
  });
});
