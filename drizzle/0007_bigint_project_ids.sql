-- Sharded projects.id is already a BIGINT in SingleStore, even when originally
-- declared as INT AUTO_INCREMENT. Only the team's non-key link needs widening.
ALTER TABLE `development_hackathon_teams` ADD COLUMN `project_id_bigint` bigint;--> statement-breakpoint
UPDATE `development_hackathon_teams` SET `project_id_bigint` = `project_id`;--> statement-breakpoint
ALTER TABLE `development_hackathon_teams` DROP COLUMN `project_id`;--> statement-breakpoint
ALTER TABLE `development_hackathon_teams` CHANGE `project_id_bigint` `project_id`;