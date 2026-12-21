import { describe, expect, it } from "vitest";
import { authorName, displayName } from "@/server/profiles/display-name";

describe("displayName", () => {
  it("POST-EC-11: a deleted author shows as Deleted user", () => {
    expect(displayName(null, null)).toBe("Deleted user");
  });

  it("COMMENT-EC-09: a deleted comment author shows as Deleted user", () => {
    expect(displayName(null, { nameModerationState: "published" })).toBe(
      "Deleted user",
    );
  });

  it("MOD-EC-07: a held name shows as Anonymous user", () => {
    expect(
      displayName({ name: "Ann" }, { nameModerationState: "pending" }),
    ).toBe("Anonymous user");
    expect(
      displayName({ name: "Ann" }, { nameModerationState: "hidden" }),
    ).toBe("Anonymous user");
  });

  it("MOD-AC-12: a published name is shown as is", () => {
    expect(
      displayName({ name: "Ann" }, { nameModerationState: "published" }),
    ).toBe("Ann");
  });

  it("MOD-AC-12: no profile yet → the name is shown", () => {
    expect(displayName({ name: "Ann" }, null)).toBe("Ann");
  });

  it("POST-AC-12: an empty name shows as Anonymous user, never the email", () => {
    expect(
      displayName({ name: "  " }, { nameModerationState: "published" }),
    ).toBe("Anonymous user");
  });
});

describe("authorName", () => {
  it("COMMENT-AC-01: placeholder names are flagged, real names are not", () => {
    expect(authorName(null, null)).toEqual({
      name: "Deleted user",
      placeholder: true,
    });
    expect(
      authorName({ name: "Ann" }, { nameModerationState: "pending" }),
    ).toEqual({ name: "Anonymous user", placeholder: true });
    expect(authorName({ name: "  " }, null)).toEqual({
      name: "Anonymous user",
      placeholder: true,
    });
    // A real user who picked a placeholder-looking name keeps initials.
    expect(authorName({ name: "Deleted user" }, null)).toEqual({
      name: "Deleted user",
      placeholder: false,
    });
  });
});
