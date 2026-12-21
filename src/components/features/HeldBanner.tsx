import { Alert } from "@/components/primitives";

/**
 * The panel on a held post (UI spec "Author view of a held post", "Member
 * view of a held post"; POST-EC-04/17). No moderation buttons in M1.2.
 */
export function HeldBanner({
  orgName,
  audience,
  state,
}: {
  orgName: string;
  audience: "author" | "member";
  state: "pending" | "hidden";
}) {
  if (state === "hidden")
    return (
      <Alert tone="error" title="Hidden">
        {audience === "author"
          ? `Only you and the ${orgName} team can see this post.`
          : "Hidden from visitors and search engines."}
      </Alert>
    );
  return (
    <Alert tone="warning" title="Awaiting approval">
      {audience === "author"
        ? `Only you and the ${orgName} team can see this post. The team reviews new ideas before they appear on the board. Voting and comments open once it's approved.`
        : "Hidden from visitors and search engines until approved."}
    </Alert>
  );
}
