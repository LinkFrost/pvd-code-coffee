"use client";

import type { MDXEditorMethods } from "@mdxeditor/editor";
import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { ForwardRefEditor } from "../mdx/ForwardRedEditor";
import { NewsPostContent } from "./NewsPostContent";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";
import {
  newsPostCategories,
  newsPostContentSchema,
  newsPostStatusBadgeClasses,
  newsPostStatusLabels,
  type NewsPostCategory,
  type NewsPostStatus,
} from "~/utils/newsUtils";
import { api, type RouterOutputs } from "~/trpc/react";
import { cn } from "~/utils/tailwindUtils";

type NewsEditorProps = {
  post?: RouterOutputs["news"]["getPostForEditing"];
};

type TitleStatus = "idle" | "checking" | "available" | "taken";

export function NewsEditor({ post }: NewsEditorProps) {
  const router = useRouter();

  const utils = api.useUtils();

  const editorRef = useRef<MDXEditorMethods>(null);
  const previewId = useId();

  const [title, setTitle] = useState(post?.title ?? "");
  const [category, setCategory] = useState<NewsPostCategory>(
    post?.category ?? "News",
  );
  const [shortDescription, setShortDescription] = useState(
    post?.short_description ?? "",
  );
  const [content, setContent] = useState(post?.content ?? "");
  const [previewContent, setPreviewContent] = useState<string | null>(null);
  const [titleStatus, setTitleStatus] = useState<TitleStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  const createPost = api.news.createPost.useMutation();
  const updatePost = api.news.updatePost.useMutation();
  const deletePost = api.news.deletePost.useMutation();

  const isSaving = createPost.isPending || updatePost.isPending;
  const isDeleting = deletePost.isPending;
  const isWorking = isSaving || isDeleting;
  const isPreviewing = previewContent !== null;
  const isComplete = newsPostContentSchema.safeParse({
    title,
    category,
    short_description: shortDescription,
    content: previewContent ?? content,
  }).success;
  const isSubmitDisabled =
    isWorking ||
    !isComplete ||
    titleStatus === "checking" ||
    titleStatus === "taken";

  const readContent = () =>
    previewContent ?? editorRef.current?.getMarkdown() ?? content;

  const checkTitleAvailability = async () => {
    const trimmedTitle = title.trim();

    if (!trimmedTitle) {
      setTitleStatus("idle");
      return false;
    }

    setTitleStatus("checking");

    try {
      const isAvailable = await utils.news.isPostTitleAvailable.fetch({
        title: trimmedTitle,
        ...(post ? { excludePostId: post.id } : {}),
      });

      setTitleStatus(isAvailable ? "available" : "taken");
      return isAvailable;
    } catch {
      setTitleStatus("idle");
      setMessage("The title could not be checked. Please try again.");
      return false;
    }
  };

  const savePost = async (status: NewsPostStatus) => {
    setMessage(null);
    setErrors({});

    const parsed = newsPostContentSchema.safeParse({
      title,
      category,
      short_description: shortDescription,
      content: readContent(),
    });

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors);
      return;
    }

    const isTitleAvailable = await checkTitleAvailability();

    if (!isTitleAvailable) {
      return;
    }

    try {
      if (post) {
        await updatePost.mutateAsync({
          postId: post.id,
          ...parsed.data,
          status,
        });
      } else {
        await createPost.mutateAsync({
          ...parsed.data,
          status,
        });
      }

      await Promise.all([
        utils.news.getManageablePosts.invalidate({ scope: "mine" }),
        utils.news.getManageablePosts.invalidate({ scope: "others" }),
        utils.news.getPublishedPosts.invalidate(),
        post
          ? utils.news.getPostForEditing.invalidate({ postId: post.id })
          : Promise.resolve(),
      ]);

      setMessage(
        status === "published"
          ? "Post published successfully."
          : "Draft saved successfully.",
      );

      if (!post) {
        setTitle("");
        setCategory("News");
        setShortDescription("");
        setContent("");
        setPreviewContent(null);
        setTitleStatus("idle");
        editorRef.current?.setMarkdown("");
      }

      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "The post could not be saved. Please try again.",
      );
    }
  };

  const handleDeletePost = async () => {
    if (
      !post ||
      !window.confirm(`Delete "${post.title}"? This action cannot be undone.`)
    ) {
      return;
    }

    setMessage(null);

    try {
      await deletePost.mutateAsync({ postId: post.id });
      await Promise.all([
        utils.news.getManageablePosts.invalidate({ scope: "mine" }),
        utils.news.getManageablePosts.invalidate({ scope: "others" }),
        utils.news.getPublishedPosts.invalidate(),
      ]);

      router.push("/news/editor");
      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "The post could not be deleted. Please try again.",
      );
    }
  };

  return (
    <div className="rounded-xl border border-neutral-200 bg-white shadow-sm">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 px-6 pt-6">
        <h2 className="font-din text-2xl font-semibold">
          {post ? "Edit Post" : "Create a New Post"}
        </h2>

        {post && (
          <Badge className={cn(newsPostStatusBadgeClasses[post.status])}>
            {newsPostStatusLabels[post.status]}
          </Badge>
        )}
      </div>

      <FieldGroup className="px-6">
        <Field data-invalid={Boolean(errors.title)}>
          <FieldLabel htmlFor="news-title">Title</FieldLabel>

          <Input
            id="news-title"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              setTitleStatus("idle");
            }}
            onBlur={() => void checkTitleAvailability()}
            maxLength={200}
            disabled={isWorking}
          />

          <FieldError
            errors={errors.title?.map((error) => ({ message: error }))}
          />

          {titleStatus === "checking" && (
            <FieldDescription>Checking title availability…</FieldDescription>
          )}

          {titleStatus === "available" && (
            <FieldDescription className="text-blue-700">
              This title is available.
            </FieldDescription>
          )}

          {titleStatus === "taken" && (
            <FieldError>A news post with this title already exists.</FieldError>
          )}
        </Field>

        <Field data-invalid={Boolean(errors.category)}>
          <FieldLabel htmlFor="news-category">Category</FieldLabel>

          <Select
            value={category}
            onValueChange={(value) => setCategory(value as NewsPostCategory)}
            disabled={isWorking}
          >
            <SelectTrigger id="news-category">
              <SelectValue placeholder="Select a category" />
            </SelectTrigger>

            <SelectContent>
              {newsPostCategories.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <FieldError
            errors={errors.category?.map((error) => ({ message: error }))}
          />
        </Field>

        <Field data-invalid={Boolean(errors.short_description)}>
          <FieldLabel htmlFor="news-description">Short description</FieldLabel>

          <Textarea
            id="news-description"
            value={shortDescription}
            onChange={(event) => setShortDescription(event.target.value)}
            maxLength={500}
            rows={4}
            disabled={isWorking}
          />

          <FieldDescription>
            This summary appears on the News feed.
          </FieldDescription>

          <FieldError
            errors={errors.short_description?.map((error) => ({
              message: error,
            }))}
          />
        </Field>
      </FieldGroup>

      <Field className="mt-7" data-invalid={Boolean(errors.content)}>
        <div className="flex items-center justify-between gap-3 px-6">
          <FieldLabel>Post content</FieldLabel>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-controls={previewId}
            aria-expanded={isPreviewing}
            onClick={() =>
              setPreviewContent(isPreviewing ? null : readContent().trim())
            }
          >
            {isPreviewing ? "Back to editing" : "Preview article body"}
          </Button>
        </div>

        <div
          hidden={isPreviewing}
          className="min-h-96 overflow-hidden border-y border-neutral-200"
        >
          <ForwardRefEditor
            ref={editorRef}
            markdown={post?.content ?? ""}
            contentEditableClassName="news-article-content"
            onChange={setContent}
            readOnly={isWorking}
          />
        </div>
        <div
          id={previewId}
          hidden={!isPreviewing}
          className="min-h-96 border-y border-neutral-200"
        >
          {previewContent === "" ? (
            <p className="p-4 text-sm text-neutral-500">
              Add post content to preview it here.
            </p>
          ) : previewContent !== null ? (
            <NewsPostContent content={previewContent} />
          ) : null}
        </div>

        <div className="px-6">
          <FieldDescription>
            Write and format the post using Markdown. Press Shift+Enter to add a
            line break without starting a new paragraph.
          </FieldDescription>

          <FieldError
            errors={errors.content?.map((error) => ({ message: error }))}
          />
        </div>
      </Field>

      {message && (
        <p className="mt-6 px-6 text-sm text-neutral-700" role="status">
          {message}
        </p>
      )}

      <div className="mt-6 flex flex-wrap justify-end gap-3 px-6 pb-6">
        {post && (
          <Button
            type="button"
            variant="outline"
            disabled={isWorking}
            onClick={handleDeletePost}
          >
            {isDeleting ? "Deleting…" : "Delete post"}
          </Button>
        )}

        <Button
          type="button"
          variant="outline"
          disabled={isSubmitDisabled}
          onClick={() => savePost("unpublished")}
        >
          {isSaving ? "Saving…" : "Save as draft"}
        </Button>

        <Button
          type="button"
          variant="cncDefault"
          disabled={isSubmitDisabled}
          onClick={() => savePost("published")}
        >
          {isSaving ? "Publishing…" : "Publish to news feed"}
        </Button>
      </div>
    </div>
  );
}
