/**
 * Return-to target after sign-in (AUTH-AC-06, AUTH-EC-08). Shared by the
 * login page (server) and the login form (client), so no Next imports.
 *
 * Accepts only a same-origin relative path; anything else becomes "/".
 * The value is decoded once to catch encoded tricks (`/%2F%2Fevil.com`);
 * a value that fails to decode is rejected. Browsers treat `\` like `/` and
 * drop tabs/newlines in URLs, so backslashes and control characters are
 * refused outright rather than normalised.
 */
export function safeReturnTo(value: string | null | undefined): string {
  if (!value) return "/";
  // Encoded `/` or `\` is never needed in our paths, and Better Auth rejects
  // such callback URLs (sign-in would fail instead of falling back).
  if (/%(2f|5c)/i.test(value)) return "/";
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return "/";
  }
  for (const candidate of [value, decoded]) {
    if (!candidate.startsWith("/")) return "/";
    if (candidate.includes("//")) return "/";
    if (candidate.includes("\\")) return "/";
    if (/[\u0000-\u001f\u007f]/.test(candidate)) return "/";
    if (/^[a-z][a-z0-9+.-]*:/i.test(candidate)) return "/";
  }
  return value;
}

/**
 * The sign-in URL that comes back to `pathname` + `search` (AUTH-AC-06,
 * VOTE-AC-10). The path stays plain (safeReturnTo refuses an encoded "/");
 * only the query is encoded, so its `&` doesn't split the login URL.
 */
export function signInHref(pathname: string, search: string): string {
  const query = search.startsWith("?") ? search.slice(1) : search;
  return query
    ? `/login?returnTo=${pathname}?${encodeURIComponent(query)}`
    : `/login?returnTo=${pathname}`;
}
