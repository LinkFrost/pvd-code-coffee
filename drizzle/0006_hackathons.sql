-- Use columnstore tables so the feature also runs on SingleStore shared tiers.
CREATE TABLE IF NOT EXISTS `development_hackathon_events` (
	`id` varchar(36) NOT NULL,
	`title` varchar(160) NOT NULL,
	`description` text NOT NULL,
	`location` text NOT NULL,
	`event_at` datetime NOT NULL,
	`submissions_start_at` datetime NOT NULL,
	`submissions_end_at` datetime NOT NULL,
	`submissions_enabled` boolean NOT NULL DEFAULT false,
	`submissions_closed_at` datetime NULL DEFAULT NULL,
	`voting_start_at` datetime NOT NULL,
	`voting_end_at` datetime NOT NULL,
	`voting_enabled` boolean NOT NULL DEFAULT false,
	`voting_closed_at` datetime NULL DEFAULT NULL,
	`mutation_version` int NOT NULL DEFAULT 0,
	CONSTRAINT `development_hackathon_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `development_hackathon_team_members` (
	`event_id` varchar(36) NOT NULL,
	`account_id` varchar(64) NOT NULL,
	`team_id` varchar(36) NOT NULL,
	`user_id` bigint NOT NULL,
	CONSTRAINT `development_hackathon_team_members_event_id_account_id_pk` PRIMARY KEY(`event_id`,`account_id`),
	KEY `hackathon_member_team_idx` (`event_id`,`team_id`),
	SHARD KEY (`event_id`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `development_hackathon_teams` (
	`event_id` varchar(36) NOT NULL,
	`id` varchar(36) NOT NULL,
	`name` varchar(100) NOT NULL,
	`name_key` varchar(100) NOT NULL,
	`creator_user_id` bigint NOT NULL,
	`creator_account_id` varchar(64) NOT NULL,
	`project_id` int,
	`placement` int,
	CONSTRAINT `development_hackathon_teams_event_id_id_pk` PRIMARY KEY(`event_id`,`id`),
	KEY `hackathon_team_name_idx` (`event_id`,`name_key`),
	KEY `hackathon_team_placement_idx` (`event_id`,`placement`),
	SHARD KEY (`event_id`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `development_hackathon_votes` (
	`event_id` varchar(36) NOT NULL,
	`voter_account_id` varchar(64) NOT NULL,
	`team_id` varchar(36) NOT NULL,
	CONSTRAINT `development_hackathon_votes_event_id_voter_account_id_pk` PRIMARY KEY(`event_id`,`voter_account_id`),
	KEY `hackathon_vote_team_idx` (`event_id`,`team_id`),
	SHARD KEY (`event_id`)
);
--> statement-breakpoint
ALTER TABLE `development_projects` ADD COLUMN `project_type` varchar(32) DEFAULT 'Project' NOT NULL;--> statement-breakpoint
ALTER TABLE `development_projects` ADD COLUMN `team_member_ids` text DEFAULT '[]' NOT NULL;