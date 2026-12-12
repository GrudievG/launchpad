import { createAuthClient } from "better-auth/react";
import {
  magicLinkClient,
  organizationClient,
} from "better-auth/client/plugins";

// Same-origin: baseURL defaults to the current origin + /api/auth.
export const authClient = createAuthClient({
  plugins: [magicLinkClient(), organizationClient()],
});
