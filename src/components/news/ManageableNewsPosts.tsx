"use client";

import { Pencil } from "lucide-react";
import Link from "next/link";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Spinner } from "~/components/ui/spinner";
import { api, type RouterOutputs } from "~/trpc/react";
import { formatDate } from "~/utils/dateUtils";
import {
  newsPostCategoryBadgeClasses,
  newsPostStatusBadgeClasses,
  newsPostStatusLabels,
} from "~/utils/newsUtils";
import { cn } from "~/utils/tailwindUtils";

type ManageablePost = RouterOutputs["news"]["getManageablePosts"][number];

const displayName = (
  username: string | null | undefined,
  firstName: string | null | undefined,
  lastName: string | null | undefined,
) => {
  const fullName = [firstName, lastName].filter(Boolean).join(" ");

  return fullName.length > 0 ? fullName : (username ?? "Unknown");
};

const authorName = (post: ManageablePost) =>
  displayName(post.author_username, post.author_first_name, post.author_last_name);

const lastEditorName = (post: ManageablePost) =>
  displayName(
    post.last_editor_username,
    post.last_editor_first_name,
    post.last_editor_last_name,
  );

type ManageableNewsPostsProps = {
  scope: "mine" | "others";
};

export function ManageableNewsPosts({ scope }: ManageableNewsPostsProps) {
  const posts = api.news.getManageablePosts.useQuery({ scope });

  if (posts.isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-neutral-600">
        <Spinner className="size-6" />
        <span>
          {scope === "mine" ? "Loading your posts…" : "Loading other posts…"}
        </span>
      </div>
    );
  }

  if (posts.isError) {
    return (
      <p className="py-6 text-neutral-600">
        {scope === "mine"
          ? "Your saved posts could not be loaded."
          : "Posts from other authors could not be loaded."}
      </p>
    );
  }

  if (!posts.data?.length) {
    return (
      <p className="py-6 text-neutral-600">
        {scope === "mine"
          ? "You have not created any news posts yet."
          : "No posts from other authors."}
      </p>
    );
  }

  return (
    <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
      {posts.data.map((post) => (
        <Card key={post.id} className="transition-shadow hover:shadow-md">
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <CardTitle className="font-din text-xl">{post.title}</CardTitle>

              <div className="flex flex-wrap justify-end gap-2">
                <Badge
                  variant="secondary"
                  className={cn(
                    "font-normal",
                    newsPostCategoryBadgeClasses[post.category],
                  )}
                >
                  {post.category}
                </Badge>

                <Badge className={cn(newsPostStatusBadgeClasses[post.status])}>
                  {newsPostStatusLabels[post.status]}
                </Badge>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-2 text-sm text-neutral-600">
            <p>By {authorName(post)}</p>
            <p>Last edited by {lastEditorName(post)}</p>
            <p>Updated {formatDate(post.updated_on)}</p>
          </CardContent>

          <CardFooter>
            <Button asChild variant="outline" size="sm">
              <Link href={`/news/editor/${post.id}`}>
                <Pencil className="h-4 w-4" />
                Edit
              </Link>
            </Button>
          </CardFooter>
        </Card>
      ))}
    </div>
  );
}