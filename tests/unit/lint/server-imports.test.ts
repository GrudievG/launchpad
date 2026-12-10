import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

async function errorRuleIds(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((m) => m.severity === 2).map((m) => m.ruleId);
}

describe("src/server import restrictions", () => {
  it("forbids next/* in src/server", async () => {
    const ids = await errorRuleIds(
      'import { headers } from "next/headers";\nexport const h = headers;\n',
      "src/server/x.ts",
    );
    expect(ids).toContain("no-restricted-imports");
  });
  it("forbids react in src/server", async () => {
    const ids = await errorRuleIds(
      'import React from "react";\nexport const r = React;\n',
      "src/server/x.ts",
    );
    expect(ids).toContain("no-restricted-imports");
  });
  it("allows next/* and react outside src/server", async () => {
    const ids = await errorRuleIds(
      'import { headers } from "next/headers";\nimport React from "react";\nexport const a = [headers, React];\n',
      "src/app/x.tsx",
    );
    expect(ids).not.toContain("no-restricted-imports");
  });
});
