import rehypeRaw from "rehype-raw";

const parseRaw = rehypeRaw();
type Root = Parameters<typeof parseRaw>[0];
type VFile = Parameters<typeof parseRaw>[1];
type Element = Extract<Root["children"][number], { type: "element" }>;

export function rehypeNewsFormatting() {
  return (tree: Root, file: VFile) => {
    let hasUnderline = false;

    const visit = (parent: Root | Element) => {
      for (const [index, node] of parent.children.entries()) {
        if (node.type === "element") {
          visit(node);
        }
        if (node.type !== "raw") continue;

        if (/^<\/?u>$/i.test(node.value)) {
          hasUnderline = true;
          continue;
        }

        if (/^\s*<img[\s/>]/i.test(node.value)) {
          // A resized MDXEditor image is raw HTML. Parse it in isolation and
          // carry over only the attributes used by the image editor.
          const parsed = parseRaw({ type: "root", children: [node] }, file);
          const children = parsed.children.filter(
            (child) => child.type !== "text" || child.value.trim(),
          );
          const [image] = children;
          if (
            children.length === 1 &&
            image?.type === "element" &&
            image.tagName === "img"
          ) {
            const { src, alt, title, width, height } = image.properties;
            parent.children[index] = {
              type: "element",
              tagName: "img",
              properties: { src, alt, title, width, height },
              children: [],
            };
            continue;
          }
        }

        parent.children[index] = { type: "text", value: node.value };
      }
    };

    visit(tree);

    // The only raw tokens left are bare underline tags.
    return hasUnderline ? parseRaw(tree, file) : tree;
  };
}
