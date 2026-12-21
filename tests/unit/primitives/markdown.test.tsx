import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "@/components/primitives/Markdown";

const render = (source: string) =>
  renderToStaticMarkup(<Markdown source={source} />);

describe("Markdown renderer", () => {
  it("POST-EC-03: Markdown drops <script>, raw <img onerror>, and javascript: links", () => {
    const html = render(
      [
        "Hello **world**",
        "",
        "<script>alert(1)</script>",
        "",
        '<img src="x" onerror="alert(2)">',
        "",
        "[click](javascript:alert(3))",
        "",
        '<a href="javascript:alert(4)">raw link</a>',
      ].join("\n"),
    );
    expect(html).toContain("<strong>world</strong>");
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img/i);
    expect(html).not.toMatch(/onerror/i);
    expect(html).not.toMatch(/javascript:/i);
  });

  it('POST-EC-03: links get rel="nofollow ugc noopener"', () => {
    const html = render("[docs](https://example.com/docs)");
    expect(html).toContain('href="https://example.com/docs"');
    expect(html).toContain('rel="nofollow ugc noopener"');
  });

  it("COMMENT-EC-12: same renderer for comments", () => {
    const html = render(
      'Same here! <iframe src="https://evil.test"></iframe> <b onclick="x()">bold</b> [x](javascript:void(0))\n\n- one\n- two',
    );
    expect(html).toContain("<li>one</li>");
    expect(html).not.toMatch(/<iframe/i);
    expect(html).not.toMatch(/onclick/i);
    expect(html).not.toMatch(/javascript:/i);
  });
});
