import ReactMarkdown, { type Components } from "react-markdown";
import rehypeSanitize from "rehype-sanitize";

// User content (posts, comments): POST-EC-03, COMMENT-EC-12.
// Raw HTML is never parsed (no rehype-raw), and rehype-sanitize's default
// (GitHub) schema strips unsafe URLs such as javascript:.
const components: Components = {
  a: ({ href, title, children }) => (
    <a
      href={href}
      title={title}
      rel="nofollow ugc noopener"
      className="text-link underline underline-offset-2"
    >
      {children}
    </a>
  ),
};

export function Markdown({ source }: { source: string }) {
  return (
    <div className="[&_code]:bg-muted [&_pre]:bg-subtle flex flex-col gap-3 text-[15px] leading-6 break-words [&_code]:rounded-sm [&_code]:px-1 [&_code]:font-mono [&_code]:text-sm [&_ol]:list-decimal [&_ol]:pl-6 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:p-3 [&_ul]:list-disc [&_ul]:pl-6">
      <ReactMarkdown rehypePlugins={[rehypeSanitize]} components={components}>
        {source}
      </ReactMarkdown>
    </div>
  );
}
