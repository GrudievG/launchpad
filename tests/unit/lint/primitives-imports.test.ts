import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

async function errorRuleIds(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((m) => m.severity === 2).map((m) => m.ruleId);
}

const banned = [
  "@/components/ui/button",
  "@radix-ui/react-slot",
  "radix-ui",
  "@base-ui-components/react",
  "sonner",
  "lucide-react",
];

describe("third-party UI imports only through primitives", () => {
  for (const mod of banned) {
    const code = `import * as X from "${mod}";\nexport const x = X;\n`;
    for (const file of [
      "src/components/features/x.tsx",
      "src/app/x.tsx",
      "src/server/x.ts",
    ]) {
      it(`forbids ${mod} in ${file}`, async () => {
        expect(await errorRuleIds(code, file)).toContain(
          "no-restricted-imports",
        );
      });
    }
    it(`allows ${mod} in src/components/primitives`, async () => {
      expect(
        await errorRuleIds(code, "src/components/primitives/x.tsx"),
      ).not.toContain("no-restricted-imports");
    });
  }
  it("allows @/components/primitives everywhere", async () => {
    expect(
      await errorRuleIds(
        'import { Button } from "@/components/primitives";\nexport const b = Button;\n',
        "src/app/x.tsx",
      ),
    ).not.toContain("no-restricted-imports");
  });
});
