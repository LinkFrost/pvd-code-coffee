# Hackathons: end-to-end architecture

Hackathons are public events with a published schedule and two **manually controlled** phases: submissions and voting. A team owns its submission, a Clerk account owns its ballot, and admins award placements after voting. Submissions live in their own table; they share editor UI and display utilities with Projects, not Project records.

## Event lifecycle

![Hackathon lifecycle: admins publish the schedule and open and close submissions before voting. Attendee pages poll until voting closes; later placement changes require a reload in other browsers.](hackathon-lifecycle.png)

[Open full-size diagram](hackathon-lifecycle.png) · [Mermaid source](hackathon-lifecycle.mmd)

To regenerate the image after editing the Mermaid source, run this from the repository root:

```bash
npx --yes --package=@mermaid-js/mermaid-cli@11.12.0 -- mmdc \
  -i docs/hackathon-lifecycle.mmd -o docs/hackathon-lifecycle.png -b white -s 2
```

### Scheduled vs. actual timestamps

[Schedule utilities](../src/utils/hackathonSchedule.ts) are shared by the editor and server. `event_at` is required; each phase's `*_scheduled_start_at` and `*_scheduled_end_at` is optional and used for display. If both endpoints of a phase are provided, its end must be after its start. If both the submissions end and voting start are provided, voting may be scheduled to start at that end time or later. The editor parses `datetime-local` inputs as `America/New_York` wall times; `parseHackathonInput` rejects nonexistent and ambiguous daylight-saving times instead of guessing. `formatHackathonInput` fills editor fields and `formatHackathonDate` renders public dates and admin timestamps.

`getHackathonPhase` derives `started` from a non-null `*_actual_start_at`, `closed` from a non-null `*_actual_end_at`, and `open` from `started && !closed`. An admin button sends `setPhase({ eventId, phase, action })`; the server validates it with `phaseTransitionError` and records its current time in the corresponding actual column. You must start a phase before ending it, and close submissions before starting voting. Repeated or reversed transitions are rejected; there is no reopen operation, scheduled job, or deadline check on participant writes. Changing the published schedule never touches actual timestamps.

## Pages and components

The desktop and mobile [top navigation](../src/components/layout/TopNav.tsx) link to the public list. The [Admin Dashboard](../src/app/admin/dashboard/page.tsx) and the admin-only button on the public list link to Manage Hackathons.

- [`/hackathons`](../src/app/hackathons/page.tsx) is the public list. It calls `hackathons.list` on the server and renders [HackathonCard](../src/components/hackathons/HackathonCard.tsx) for each event.
- [`/admin/hackathons`](../src/app/admin/hackathons/page.tsx) is the management list. It uses the same server query and shadcn cards, with an Edit action on each card and a Create Hackathon button.
- [`/admin/hackathons/new`](../src/app/admin/hackathons/new/page.tsx) and [`/admin/hackathons/[eventId]/edit`](../src/app/admin/hackathons/%5BeventId%5D/edit/page.tsx) share [HackathonEditor](../src/components/hackathons/HackathonEditor.tsx). The edit route loads the event server-side and shows both the Manage Hackathons link and the link back to the event. The form edits the title, optional short description (under Title, max 160 characters), full Markdown description, location, event date/time, and scheduled times. `PhaseControls` is a separate set of actions shown only for existing events; it displays actual open/close timestamps.
- [`/hackathons/[eventId]`](../src/app/hackathons/%5BeventId%5D/page.tsx) validates the UUID and uses a React-cached server loader shared by the page and `generateMetadata`; missing events return 404. The metadata uses the event title and short description, falling back to an excerpt of the full Markdown (160-character cutoff; cards use the default 120). The server passes the event data and an admin flag to [HackathonEvent](../src/components/hackathons/HackathonEvent.tsx), which renders the public header and admin Edit link.
- [`/hackathons/[eventId]/submissions/[teamId]`](../src/app/hackathons/%5BeventId%5D/submissions/%5BteamId%5D/page.tsx) validates both UUIDs and loads the public entry, event, and session. It shows tags, repository and optional project links, the team roster with profile links where available, and Markdown. Only a current teammate sees Edit, and only while submissions are open. Back navigation goes to the event's Submissions tab.
- [`/hackathons/[eventId]/submissions/[teamId]/edit`](../src/app/hackathons/%5BeventId%5D/submissions/%5BteamId%5D/edit/page.tsx) handles both first-time submission and editing. It redirects visitors to sign-in; a signed-in non-teammate or a caller arriving after submissions close is redirected to the Submissions tab. Invalid IDs and missing records reported by the API return 404. It loads `submissionForEditing` and passes a `hackathon` configuration to [ProjectEditor](../src/components/projects/ProjectEditor.tsx).

### Public event tabs

[HackathonEvent](../src/components/hackathons/HackathonEvent.tsx) uses the [shadcn Tabs wrapper](../src/components/ui/tabs.tsx). Details is the default. `?tab=submissions`, `?tab=voting`, and `?tab=winners` are shareable when the corresponding tab is available; unavailable or unknown values fall back to Details. Tab switching uses `history.replaceState`, with no new history entry or full page navigation.

- **Details:** the published schedule (including a fallback when dates are unannounced), live phase badges, and the full event description rendered as Markdown. The short description is for cards and metadata only.
- **Submissions:** [TeamPanel](../src/components/hackathons/TeamPanel.tsx) handles sign-in, team creation, name and roster edits, and add/edit/view submission links. A signed-in teammate can consult their roster after submissions close, but can no longer change it. The member picker waits 250 ms after typing and queries only with at least two characters and available room. It searches eligible users by username/first/last name and returns up to 12 matches.
- **Voting:** appears once voting has started. [VotingPanel](../src/components/hackathons/VotingPanel.tsx) uses `Ballot` to show sign-in, an eligible entry selector, or the user's recorded vote. The selector disables the user's own team. On close the tab remains visible and renders `VotingResults`, a public list ranked by vote count. Admins can use `PlacementEditor` on each row.
- **Winners:** appears when the submissions payload includes at least one non-null placement. It shows only placed teams, sorted by position. Both Winners and Submissions use `SubmissionGrid` and [HackathonSubmissionCard](../src/components/hackathons/HackathonSubmissionCard.tsx). Cards show the team, an excerpt, up to three tags using Projects' tag colors, and placement badges (gold, silver, bronze for the podium and default styling for other places).

### Shared submission editor, Markdown, and GitHub

In hackathon mode `ProjectEditor` hides Status and skips global Project name availability checks. It submits to `hackathons.saveSubmission`, with `isEditing` based on whether a submission was loaded. The server requires a name (up to 200 characters) and repository URL, allows an optional project URL and empty Markdown description (max 16,000 characters), and accepts up to 32 user-supplied tags. Both URLs, when provided, must be HTTP(S). The event title is an additional first tag; the edit query removes it from the editable list. Ordinary Project saves still use the `projects` router. The Projects page and search don't need a hackathon exclusion filter because their queries don't read the submission table.

[ProjectTagsCombobox](../src/components/projects/ProjectTagsCombobox.tsx) offers the shared technology tags; the automatic event tag is shown separately. [RepositorySourceRadioGroup](../src/components/projects/RepositorySourceRadioGroup.tsx) switches between the GitHub picker and a manually entered repository URL. The GitHub picker reuses [`projects.getUserGithubRepos`](../src/server/api/routers/projects.ts), which uses the signed-in user's Clerk GitHub OAuth token to list repositories.

[MarkdownEditorField](../src/components/mdx/MarkdownEditorField.tsx) exposes the current Markdown to both editors through `readMarkdown`. [MarkdownContent](../src/components/mdx/MarkdownContent.tsx) renders event and submission descriptions using `react-markdown` with GFM and the [site's formatting plugin](../src/components/mdx/rehypeMdxFormatting.ts).

README display is separate from the GitHub picker. [GitHub URL utilities](../src/utils/githubRepoUrl.ts) recognize `github.com` and `www.github.com` owner/repo paths; README is saved as enabled only for a recognized GitHub URL. The public submission page loads it under Suspense via [fetchProjectReadme](../src/server/lib/githubUtils.ts), which fetches the default-branch README without the user's token and requests one-hour revalidation. [ProjectReadmeAccordion](../src/components/projects/ProjectReadmeAccordion.tsx) uses a separate renderer that enables raw HTML via `rehype-raw` without an explicit sanitization plugin; `MarkdownContent` does not enable that plugin.

## tRPC, authorization, and write rules

The [root router](../src/server/api/root.ts) mounts `hackathons` from the [event router](../src/server/api/routers/hackathons.ts), which also composes the [participation](../src/server/hackathons/participation.ts) and [voting](../src/server/hackathons/voting.ts) procedures. Server pages use the [server caller](../src/trpc/server.ts); client components use [tRPC React Query hooks](../src/trpc/react.tsx) over the [Next.js `/api/trpc` handler](../src/app/api/trpc/%5Btrpc%5D/route.ts). SuperJSON preserves `Date` values across the transport. Local user IDs in roster responses are explicitly encoded as strings and validated/coerced to `bigint` on writes.

The [admin layout](../src/app/admin/hackathons/layout.tsx) redirects non-admin visitors away from management pages to `/`. The API separately enforces access through [tRPC middleware](../src/server/api/trpc.ts): public reads need no session, `signedInProcedure` returns `UNAUTHORIZED` without a Clerk user ID, and `adminProcedure` additionally requires `sessionClaims.metadata.role === "admin"` (otherwise `FORBIDDEN`). Client button visibility isn't authorization.

### Events

- **`list`** — public query; returns event details newest `event_at` first, without the internal mutation counter.
- **`get({ eventId })`** — public query; returns the event plus derived submissions and voting states, or `NOT_FOUND`.
- **`create(details)`** — admin mutation; validates the details and publishes a new UUID-keyed event. Both phases start unset.
- **`update({ eventId, details })`** — admin mutation; updates public event details and schedule. If the title changes, it rewrites each submission's leading event tag in the same transaction, retaining unrelated tags.
- **`setPhase({ eventId, phase, action })`** — admin mutation; accepts `submissions` or `voting` and `start` or `end`. It records the actual timestamp only for a valid transition.

### Teams and submissions

- **`myTeam({ eventId })`** — signed-in query; returns the caller's team, roster, creator flag, and whether an entry exists, or `null` for no membership.
- **`findMembers({ eventId, query })`** — signed-in query while submissions are open. It excludes the caller, profiles without a Clerk ID, and accounts already on a team at this event.
- **`createTeam({ eventId, name, memberIds })`** — signed-in mutation while submissions are open. The creator must have a synced site profile and must not already belong to a team at the event. The creator is added automatically; up to three other users may be added directly. There is no invitation acceptance step.
- **`renameTeam({ eventId, teamId, name })`**, **`addMembers({ eventId, teamId, memberIds })`** — signed-in teammate mutations while submissions are open. Names are trimmed, limited to 100 characters, and compared by an NFKC-normalized, lowercase key for uniqueness within an event. Member addition checks existing profiles, distinct Clerk accounts, event membership, and the four-person cap.
- **`removeMember({ eventId, teamId, memberId })`** — allowed during submissions only, by the team creator. The creator cannot remove themself.
- **`submissions({ eventId })`** — public query; joins teams with saved entries, parses tags, and includes placements. Teams without a submission are excluded. Rows are ordered by team name and then team ID.
- **`submission({ eventId, teamId })`** — public query; returns one saved entry and the roster, or `NOT_FOUND`. Neither public submission read requires voting to have started or submissions to be closed.
- **`submissionForEditing({ eventId, teamId })`** — signed-in teammate query while submissions are open. Returns the event title, team name, and editable fields if the team has already submitted.
- **`saveSubmission({ eventId, teamId, isEditing, fields })`** — signed-in teammate mutation while submissions are open. Checks whether an entry exists before choosing insert or update; if that does not match `isEditing`, the stale request gets a `CONFLICT` instead of overwriting an entry created since the editor loaded. The row belongs to the team, regardless of which teammate saved it.

### Ballots, results, and placements

- **`myBallot({ eventId })`** — signed-in query; returns `votedFor` and `ownTeam` (both may be `null`).
- **`castVote({ eventId, teamId })`** — signed-in mutation while voting is open. The target must have a submission at that event. A Clerk account can vote once per event, cannot vote for its own team, and does not need a team or a synced local profile to vote. There is no change or retract operation.
- **`results({ eventId })`** — public query after voting has started and closed. Counts ballots grouped by team, includes zero-vote entries, and sorts by descending vote count. Ties keep the submission-list order; there is no automatic tie-break award.
- **`setPlacement({ eventId, teamId, placement })`** — admin mutation after voting closes; validates a submitted team and a unique position per event (`1`–`999`, or `null` to clear). **Vote rank and awarded placement are independent.** Placements are stored on teams, so changing one never changes a vote or count.

[Server database helpers](../src/server/hackathons/db.ts) scope team and submission lookups to both event and team IDs. `withEvent` runs existing-event writes inside one transaction. Its first statement is a real `UPDATE` that increments `mutation_version` to acquire the event's write lock before reading phase, roster, entry, or ballot state. This serializes competing writes for the same event on SingleStore columnstores: a phase closure and a concurrent submission or vote are ordered at the database, and checks for roster size, per-event name/placement uniqueness, and one entry or ballot see the current state. Procedure failures roll back the transaction. Missing entities use `NOT_FOUND`, illegal state conflicts use `CONFLICT`, and phase or permission denials for participants use `FORBIDDEN`.

## SingleStore schema and related utilities

[Drizzle schema](../src/server/db/schema.ts) uses `singlestoreTableCreator` to prefix physical table names with `NODE_ENV` (for example, `development_hackathon_events`). The [database module](../src/server/db/index.ts) uses one `mysql2` pool configured by `SINGLESTORE_HOST`, `SINGLESTORE_PORT`, `SINGLESTORE_USER`, `SINGLESTORE_PASSWORD`, and `SINGLESTORE_DB_NAME`. Hackathons and the local user directory use this same connection; there is no hackathon-specific connection in the current implementation.

- **`hackathon_events`** — UUID `id` primary key; `title`, nullable `short_description`, Markdown `description`, `location`, required `event_at`, four nullable `*_scheduled_*_at` and four nullable `*_actual_*_at` columns, and `mutation_version` (starts at 0).
- **`hackathon_teams`** — primary key `(event_id, id)` with a UUID team ID; display `name`, normalized `name_key`, creator's local `creator_user_id` and Clerk `creator_account_id`, and nullable `placement`. Secondary indexes on `(event_id, name_key)` and `(event_id, placement)` support application-enforced uniqueness checks; the indexes are not themselves unique.
- **`hackathon_team_members`** — primary key `(event_id, account_id)` enforces one roster per Clerk account per event. Rows carry `team_id` and local `user_id`; `(event_id, team_id)` is indexed for roster reads. The creator also has a membership row.
- **`hackathon_submissions`** — primary key `(event_id, team_id)` enforces one submission per team. Stores `name`, Markdown `description`, `repo_url`, `include_readme`, nullable `project_url`, `tags` as JSON text (default `[]`), and `created_on`/`updated_on` timestamps. There is no Project ID, creator user ID, or Status.
- **`hackathon_votes`** — primary key `(event_id, voter_account_id)` enforces one ballot per Clerk account; `team_id` is the chosen submission's team. `(event_id, team_id)` supports counting votes.
- **Existing `users`** — local bigint `id` is used for picking and displaying members, and `clerk_id` is used for account identity. The [verified Clerk webhook](../src/app/api/webhooks/route.ts) calls [profile sync helpers](../src/server/api/routers/clerkWebhook.ts) to maintain this directory. The roster uses a left join so a removed local profile doesn't erase historical membership; the UI falls back to “Former member” if it has no name or username.

The schema does not declare foreign keys between these tables. The server validates links and joins teams, submissions, and ballots by event and team, not by a team ID alone. There is no event or team delete operation in the router.

[Submission utilities](../src/utils/hackathonSubmission.ts) hold the form schema and `MAX_TEAM_SIZE`, generate event/entry URLs, format member names, prepend the event title tag while removing exact duplicates of that title, and replace the old leading tag on an event rename. [Project utilities](../src/utils/projectUtils.ts) provide the shared JSON tag parser/serializer, tag options and badge classes (neutral fallback for unknown tags), and plain-text Markdown excerpts. [Tailwind utilities](../src/utils/tailwindUtils.ts) merge badge classes in the submission card. The phase/date helpers live in [`hackathonSchedule.ts`](../src/utils/hackathonSchedule.ts) as described above.

## Refresh behavior and cache boundaries

- **Initial render:** the event page seeds `hackathons.get` from the server. `hackathons.submissions` runs in the browser independently of the selected tab. Changing tabs does not refresh the server page. The signed-in team and ballot queries run when their respective panel is mounted; the results query runs when the closed Voting panel is shown.
- **Polling:** the public page polls `get` every 10 seconds and `submissions` every 15 seconds until it observes that voting has closed. The signed-in team panel polls `myTeam` every 15 seconds while submissions are open. These are normal foreground query intervals, not a push channel. `myBallot` and `results` have no polling interval. The admin editor's mounted `PhaseControls` polls `get` every 10 seconds, even after closure.
- **Local writes:** event detail saves invalidate hackathon queries, navigate to the public event, and call `router.refresh()`. Phase actions invalidate that event's `get` on settlement. Roster writes invalidate hackathon queries even after failures. Submission saves invalidate hackathon queries, replace the URL with the public entry route, and refresh. A successful vote updates the local ballot cache immediately; a failed vote refetches event and ballot state via invalidation. Placement saves invalidate `results` and `submissions` in the admin's browser.
- **Other browsers after voting:** local invalidations are not broadcast. [React Query defaults](../src/trpc/query-client.ts) give queries a 30-minute `staleTime` and disable refetch-on-window-focus. After public polling stops, a viewer already on the page won't automatically see a later placement award or removal; a full reload is the reliable way to see the current winners and results. A stale UI cannot grant permission: the mutation always checks current phase and membership on the server.

## Schema rollout and verification

Use the [README rollout instructions](../README.md#hackathon-schema-and-verification) and the [release migration runner](../scripts/migrate-hackathons.mjs) for an existing database; `db:push` is for a new, empty database. A first install creates five Hackathon tables and also upgrades the existing Projects repository columns and backfills the News last editor. Development and production prefixes **do not** give separate quotas if they point at the same database. For databases that already have Hackathons, the manual-phase upgrade preserves the published schedule and infers actual starts for already-active or closed legacy phases. The dedicated-submission upgrade does not copy legacy Project rows and refuses to proceed while those rows remain. The nullable short-description upgrade adds no table.

Source checkpoints: [initial tables](../drizzle/0006_hackathons.sql), [manual phase columns](../drizzle/0008_manual_hackathon_phases.sql), [dedicated submissions](../drizzle/0009_dedicated_hackathon_submissions.sql), and [short description](../drizzle/0010_hackathon_short_description.sql).

- `pnpm test` covers [phase, schedule, and tag rules](../tests/hackathon-rules.test.ts), [tab visibility, keyboard navigation, and ballot states](../tests/hackathon-tabs.test.tsx), [short description fallbacks](../tests/hackathon-description.test.tsx), and the [shared editor](../tests/project-editor.test.tsx).
- Real database checks are opt-in: the [DDL suite](../tests/hackathons.singlestore-ddl.test.ts) tests upgrades, and the [workflow suite](../tests/hackathons.singlestore.test.ts) tests the tRPC rules against SingleStore, including concurrent writes. The README lists required free table slots and browser smoke-test steps.
