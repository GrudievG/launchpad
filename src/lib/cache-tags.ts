// Cache tag names (design §5.6). Pure strings: importable from src/server and
// src/app. Domain writes return these; callers pass them to updateTag.

/** Board lists of an org (post order, counts). */
export const boardTag = (orgId: string): string => `board:${orgId}`;

/** One post page (post, its published comments, display names). */
export const postTag = (postId: string): string => `post:${postId}`;

/** Org-wide public data: org name/settings and display names. */
export const orgTag = (orgId: string): string => `org:${orgId}`;
