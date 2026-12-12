/**
 * Organization plugin endpoints refused with 404 (design §4.6, ORG-AC-06/07).
 * The plugin is registered only for its tables, roles and the session's
 * active organization; every org write goes through our own Server Actions.
 * `set-active` stays open so the org switcher can set the active org.
 * Paths are relative to Better Auth's basePath (`/api/auth`).
 */
export const BLOCKED_ORG_PATH = /^\/organization\/(?!set-active$).+/;

export function isBlockedOrgPath(path: string | undefined): boolean {
  return path !== undefined && BLOCKED_ORG_PATH.test(path);
}
