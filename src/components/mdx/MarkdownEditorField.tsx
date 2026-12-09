"use client";

import type { MDXEditorMethods } from "@mdxeditor/editor";
import {
  forwardRef,
  useImperativeHandle,
  useRef,
  type ReactNode,
  type Ref,
} from "react";

import { ForwardRefEditor } from "./ForwardRedEditor";

export type MarkdownEditorFieldHandle = {
  getMarkdown: () => string;
  setMarkdown: (markdown: string) => void;
};

export const readMarkdown = (
  ref: React.RefObject<MarkdownEditorFieldHandle | null>,
  fallback: string,
) => ref.current?.getMarkdown() ?? fallback;

type MarkdownEditorFieldProps = {
  markdown: string;
  onChange?: (markdown: string) => void;
  readOnly?: boolean;
  label?: ReactNode;
  description?: ReactNode;
  contentEditableClassName?: string;
  editorClassName?: string;
  minHeightClassName?: string;
};

export const MarkdownEditorField = forwardRef(function MarkdownEditorField(
  {
    markdown,
    onChange,
    readOnly = false,
    label,
    description,
    contentEditableClassName = "markdown-content",
    editorClassName = "overflow-hidden border border-neutral-200",
    minHeightClassName = "min-h-48",
  }: MarkdownEditorFieldProps,
  ref: Ref<MarkdownEditorFieldHandle>,
) {
  const editorRef = useRef<MDXEditorMethods>(null);

  useImperativeHandle(ref, () => ({
    getMarkdown: () => editorRef.current?.getMarkdown() ?? markdown,
    setMarkdown: (next) => editorRef.current?.setMarkdown(next),
  }));

  return (
    <div className="grid gap-2">
      {label}

      <div className={`${editorClassName} ${minHeightClassName}`}>
        <ForwardRefEditor
          ref={editorRef}
          markdown={markdown}
          contentEditableClassName={contentEditableClassName}
          onChange={onChange}
          readOnly={readOnly}
        />
      </div>

      {description}
    </div>
  );
});