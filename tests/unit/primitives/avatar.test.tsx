import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Avatar } from "@/components/primitives/Avatar";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

describe("Avatar", () => {
  it("POST-AC-12: a user without a display name gets the generic icon, never invented initials", () => {
    const html = renderToStaticMarkup(<Avatar name="" />);
    expect(html).toContain('data-avatar-fallback="icon"');
    expect(text(html)).toBe("");
  });

  it("shows initials and the name for screen readers when there is one", () => {
    const html = renderToStaticMarkup(<Avatar name="Maya Chen" />);
    expect(html).not.toContain('data-avatar-fallback="icon"');
    expect(text(html)).toBe("MC Maya Chen");
  });
});
