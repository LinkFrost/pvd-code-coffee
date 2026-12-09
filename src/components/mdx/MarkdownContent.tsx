import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { rehypeMdxFormatting } from "./rehypeMdxFormatting";
import "./MarkdownContent.css";

const components: Components = {
  a: ({ node: _node, href, ...props }) => {
    const opensNewTab = href && !href.startsWith("#");

    return (
      <a
        {...props}
        href={href}
        target={opensNewTab ? "_blank" : undefined}
        rel={opensNewTab ? "noopener noreferrer" : undefined}
      />
    );
  },
};

export function MarkdownContent({
  content,
  className = "markdown-content",
}: {
  content: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeMdxFormatting]}
        components={components}
      >
        {content}
      </Markdown>
    </div>
  );
}