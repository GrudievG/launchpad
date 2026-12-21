import { serve } from "inngest/next";
import { functions } from "@/jobs";
import { inngest } from "@/server/adapters/jobs";

// Signing key and dev mode are set on the client (inngest v4).
export const { GET, POST, PUT } = serve({ client: inngest, functions });
