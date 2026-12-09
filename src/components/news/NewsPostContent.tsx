import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { rehypeNewsFormatting } from "./rehypeNewsFormatting";
import "./NewsArticleContent.css";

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

export function NewsPostContent({ content }: { content: string }) {
  return (
    <div className="news-article-content">
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeNewsFormatting]}
        components={components}
      >
        {content}
      </Markdown>
    </div>
  );
}
