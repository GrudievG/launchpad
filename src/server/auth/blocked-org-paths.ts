/**
 * Organization plugin endpoints refused with 404 (design §4.6, ORG-AC-06/07).
 * The plugin is registered only for its tables, roles and the session's
 * active organization; every org write goes through our own Server Actions.
 * `set-active` stays open so the org switcher can set the active org.
 * Paths are relative to Better Auth's basePath (`/api/auth`).
 */
export const BLOCKED_ORG_PATH = /^\/organization\/(?!set-active$).+/;

/**
 * Core endpoints refused with 404 because they write user fields shown on
 * public boards (MOD-AC-12). `/update-user` sets `user.name` and
 * `user.image` without moderation; setDisplayName is the only name writer.
 * The app has no client use of it.
 */
export const BLOCKED_USER_PATHS: ReadonlySet<string> = new Set([
  "/update-user",
]);

export function isBlockedOrgPath(path: string | undefined): boolean {
  return path !== undefined && BLOCKED_ORG_PATH.test(path);
}

/** True for every Better Auth path the before hook refuses with 404. */
export function isBlockedAuthPath(path: string | undefined): boolean {
  return (
    path !== undefined &&
    (BLOCKED_USER_PATHS.has(path) || isBlockedOrgPath(path))
  );
}
