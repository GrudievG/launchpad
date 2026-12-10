export type Role = "owner" | "admin" | "member";

const RANK: Record<Role, number> = { member: 1, admin: 2, owner: 3 };

/** True when `actual` is at least `min`. Unknown role strings never pass. */
export function hasRole(actual: string, min: Role): boolean {
  if (!Object.hasOwn(RANK, actual)) return false;
  return RANK[actual as Role] >= RANK[min];
}
