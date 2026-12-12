DO DECLARE legacy_count BIGINT;
BEGIN
	SELECT COUNT(*) INTO legacy_count FROM `development_projects` WHERE `project_type` = 'Hackathon Submission';
	IF legacy_count > 0 THEN
		RAISE USER_EXCEPTION('Remove or archive legacy Hackathon Submission rows from Projects before upgrading. See README.');
	END IF;
END;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `development_hackathon_submissions` (
	`event_id` varchar(36) NOT NULL,
	`team_id` varchar(36) NOT NULL,
	`name` varchar(200) NOT NULL,
	`description` text NOT NULL,
	`repo_url` text NOT NULL,
	`include_readme` boolean NOT NULL DEFAULT false,
	`project_url` text,
	`tags` text NOT NULL DEFAULT '[]',
	`created_on` timestamp NOT NULL,
	`updated_on` timestamp NOT NULL,
	CONSTRAINT `development_hackathon_submissions_event_id_team_id_pk` PRIMARY KEY(`event_id`,`team_id`)
);
--> statement-breakpoint
ALTER TABLE `development_hackathon_teams` DROP COLUMN `project_id`;--> statement-breakpoint
ALTER TABLE `development_projects` DROP COLUMN `team_member_ids`;--> statement-breakpoint
ALTER TABLE `development_projects` DROP COLUMN `project_type`;