import { describe, expect, it } from "vitest";
import { PROFANITY } from "@/server/org/profanity";
import { isProfane, validateSlug } from "@/server/org/slug";
import { suggestSlug } from "@/lib/suggest-slug";

const aWordFromTheList = [...PROFANITY][0]!;

describe("slug rules", () => {
  it.each([
    "ab",
    "a".repeat(41),
    "Acme",
    "acme_co",
    "-acme",
    "acme-",
    "ac--me",
    "acmé",
    "acme co",
  ])("ORG-EC-03: rejects %s without rewriting", (s) =>
    expect(validateSlug(s)).toMatchObject({ ok: false, code: "format" }),
  );
  it.each(["abc", "a".repeat(40), "acme-notes", "a1-b2"])(
    "ORG-EC-03: accepts %s",
    (s) => expect(validateSlug(s)).toEqual({ ok: true }),
  );
  it.each([
    "admin",
    "api",
    "login",
    "demo",
    "privacy",
    "orgs",
    "icon",
    "apple-icon",
    "opengraph-image",
    "twitter-image",
    "design",
  ])("ORG-EC-01: %s is reserved", (s) =>
    expect(validateSlug(s)).toMatchObject({ ok: false, code: "reserved" }),
  );
  it("ORG-EC-02: a profane token is rejected", () =>
    expect(validateSlug(`acme-${aWordFromTheList}`)).toMatchObject({
      ok: false,
      code: "profanity",
    }));
  it.each(["classic", "class-act", "scunthorpe"])(
    "ORG-EC-02: substrings are not flagged (%s)",
    (s) => expect(isProfane(s)).toBe(false),
  );
  it("suggestSlug lowercases and hyphenates", () =>
    expect(suggestSlug("  Acme  Notes! ")).toBe("acme-notes"));
});
