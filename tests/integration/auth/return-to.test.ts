import { beforeEach, describe, expect, it } from "vitest";
import {
  BASE_URL,
  clearOutbox,
  openLatestMagicLink,
  requestMagicLink,
  sessionFor,
} from "../helpers/auth";
import { oauthSignIn, stubOAuthProviders } from "../helpers/oauth";

stubOAuthProviders();
beforeEach(clearOutbox);

function locationOf(response: Response): URL {
  const location = response.headers.get("location");
  if (!location) throw new Error(`no redirect (status ${response.status})`);
  return new URL(location, BASE_URL);
}

describe("return-to after sign-in", () => {
  it("AUTH-AC-06: magic link returns to the page sign-in started from", async () => {
    await requestMagicLink("a@x.com", { callbackURL: "/acme" });
    const { response, cookies } = await openLatestMagicLink("a@x.com");
    expect(response.headers.get("location")).toMatch(/\/acme$/);
    expect(locationOf(response).origin).toBe(BASE_URL);
    expect(await sessionFor(cookies)).not.toBeNull();
  });

  it.each(["github", "google"] as const)(
    "AUTH-AC-06: OAuth (%s) returns to the page sign-in started from",
    async (provider) => {
      const { response, cookies } = await oauthSignIn(
        provider,
        { id: "1001", email: "g@x.com", emailVerified: true, name: "Grace" },
        "",
        "/acme",
      );
      expect(response.headers.get("location")).toMatch(/\/acme$/);
      expect(locationOf(response).origin).toBe(BASE_URL);
      expect(await sessionFor(cookies)).not.toBeNull();
    },
  );
});
