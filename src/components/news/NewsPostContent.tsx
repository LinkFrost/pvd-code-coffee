import { MarkdownContent } from "~/components/mdx/MarkdownContent";

export function NewsPostContent({ content }: { content: string }) {
  return <MarkdownContent content={content} />;
}