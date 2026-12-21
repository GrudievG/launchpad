// Markdown → one line of plain text, for meta descriptions (POST-AC-10).
// A heuristic, not a parser: it only has to read well in a search result,
// and its output is plain text (never rendered as HTML).

export function plainText(markdown: string): string {
  return (
    markdown
      // Fenced code blocks are dropped whole.
      .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, " ")
      // Images → alt text; links → link text.
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      // Raw HTML tags (their text stays).
      .replace(/<\/?[a-z][^>]*>/gi, " ")
      // Line-start markers: headings, quotes, list bullets and numbers.
      .replace(/^[ \t]*(#{1,6}|>+|[-*+]|\d+[.)])[ \t]+/gm, "")
      // Emphasis, strike-through and inline code markers.
      .replace(/[*_~`]+/g, "")
      .replace(/\s+/g, " ")
      .trim()
  );
}
