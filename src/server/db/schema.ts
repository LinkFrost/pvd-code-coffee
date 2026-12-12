import {
  int,
  bigint,
  text,
  timestamp,
  datetime,
  boolean,
  index,
  primaryKey,
  varchar,
  singlestoreTableCreator,
} from "drizzle-orm/singlestore-core";
import { env } from "~/env";

/**
 * This is an example of how to use the multi-project schema feature of Drizzle ORM. Use the same
 * database instance for multiple projects.
 *
 * @see https://orm.drizzle.team/docs/goodies#multi-project-schema
 */
export const createTable = singlestoreTableCreator(
  (name) => `${env.NODE_ENV}_${name}`,
);

export const users_table = createTable(
  "users",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().autoincrement(),
    clerk_id: text(),
    first_name: text(),
    last_name: text(),
    email_address: text(),
    username: text(),
    image_url: text(),
    bio: text(),
  },
  (table) => [
    index("clerk_id_index").on(table.clerk_id),
    index("username_index").on(table.username),
  ],
);

export const projects_table = createTable(
  "projects",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().autoincrement(),
    user_id: bigint({ mode: "bigint" }),
    repo_url: text(),
    include_readme: boolean("include_readme").notNull().default(false),
    project_url: text(),
    name: text(),
    description: text(),
    tags: text().notNull().default("[]"),
    status: text().notNull().default("In Development"),
    created_on: timestamp("created_on", { mode: "date" }).notNull(),
    updated_on: timestamp("updated_on", { mode: "date" }).notNull(),
  },
  (table) => [
    index("user_id_index").on(table.user_id),
    index("name_index").on(table.name),
  ],
);

export const news_posts_table = createTable(
  "news_posts",
  {
    id: int("id").primaryKey().autoincrement(),
    user_id: bigint({ mode: "bigint" }).notNull(),
    last_edited_by_user_id: bigint({ mode: "bigint" }).notNull(),
    title: text().notNull(),
    category: text().notNull().default("News"),
    short_description: text().notNull(),
    content: text().notNull(),
    status: text().notNull().default("unpublished"),
    created_on: timestamp("created_on", { mode: "date" }).notNull(),
    updated_on: timestamp("updated_on", { mode: "date" }).notNull(),
  },
  (table) => [
    index("user_id_index").on(table.user_id),
    index("news_title_index").on(table.title),
    index("status_index").on(table.status),
    index("updated_on_index").on(table.updated_on),
  ],
);

export const hackathon_events_table = createTable("hackathon_events", {
  id: varchar({ length: 36 }).primaryKey(),
  title: varchar({ length: 160 }).notNull(),
  short_description: varchar({ length: 160 }),
  description: text().notNull(),
  location: text().notNull(),
  event_at: datetime({ mode: "date" }).notNull(),
  submissions_scheduled_start_at: datetime({ mode: "date" }),
  submissions_scheduled_end_at: datetime({ mode: "date" }),
  submissions_actual_start_at: datetime({ mode: "date" }),
  submissions_actual_end_at: datetime({ mode: "date" }),
  voting_scheduled_start_at: datetime({ mode: "date" }),
  voting_scheduled_end_at: datetime({ mode: "date" }),
  voting_actual_start_at: datetime({ mode: "date" }),
  voting_actual_end_at: datetime({ mode: "date" }),
  mutation_version: int().notNull().default(0),
});

export const hackathon_teams_table = createTable(
  "hackathon_teams",
  {
    event_id: varchar({ length: 36 }).notNull(),
    id: varchar({ length: 36 }).notNull(),
    name: varchar({ length: 100 }).notNull(),
    name_key: varchar({ length: 100 }).notNull(),
    creator_user_id: bigint({ mode: "bigint" }).notNull(),
    creator_account_id: varchar({ length: 64 }).notNull(),
    placement: int(),
  },
  (table) => [
    primaryKey({ columns: [table.event_id, table.id] }),
    index("hackathon_team_name_idx").on(table.event_id, table.name_key),
    index("hackathon_team_placement_idx").on(table.event_id, table.placement),
  ],
);

export const hackathon_team_members_table = createTable(
  "hackathon_team_members",
  {
    event_id: varchar({ length: 36 }).notNull(),
    account_id: varchar({ length: 64 }).notNull(),
    team_id: varchar({ length: 36 }).notNull(),
    user_id: bigint({ mode: "bigint" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.event_id, table.account_id] }),
    index("hackathon_member_team_idx").on(table.event_id, table.team_id),
  ],
);

export const hackathon_submissions_table = createTable(
  "hackathon_submissions",
  {
    event_id: varchar({ length: 36 }).notNull(),
    team_id: varchar({ length: 36 }).notNull(),
    name: varchar({ length: 200 }).notNull(),
    description: text().notNull(),
    repo_url: text().notNull(),
    include_readme: boolean().notNull().default(false),
    project_url: text(),
    tags: text().notNull().default("[]"),
    created_on: timestamp({ mode: "date" }).notNull(),
    updated_on: timestamp({ mode: "date" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.event_id, table.team_id] })],
);

export const hackathon_votes_table = createTable(
  "hackathon_votes",
  {
    event_id: varchar({ length: 36 }).notNull(),
    voter_account_id: varchar({ length: 64 }).notNull(),
    team_id: varchar({ length: 36 }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.event_id, table.voter_account_id] }),
    index("hackathon_vote_team_idx").on(table.event_id, table.team_id),
  ],
);
