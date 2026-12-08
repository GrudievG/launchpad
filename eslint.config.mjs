import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// A later config object's `no-restricted-imports` replaces an earlier one's
// options for files both match, so src/server/** gets both groups explicitly.
const uiPatterns = {
  group: [
    "@/components/ui",
    "@/components/ui/*",
    "radix-ui",
    "@radix-ui/*",
    "@base-ui-components/*",
    "sonner",
    "lucide-react",
  ],
  message:
    "Import third-party UI only through @/components/primitives (see src/components/primitives).",
};

const serverPatterns = {
  group: ["next", "next/*", "react", "react-dom", "react/*"],
  message:
    "src/server must not import from next/* or React (business logic stays framework-free).",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    name: "launchpad/ui-only-through-primitives",
    files: ["src/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [uiPatterns] }],
    },
  },
  {
    name: "launchpad/server-no-framework-imports",
    files: ["src/server/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [uiPatterns, serverPatterns] },
      ],
    },
  },
  {
    name: "launchpad/primitives-may-import-vendors",
    files: ["src/components/primitives/**", "src/components/ui/**"],
    rules: {
      "no-restricted-imports": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  // shadcn-generated vendor code.
  globalIgnores(["src/components/ui/**"]),
]);

export default eslintConfig;
