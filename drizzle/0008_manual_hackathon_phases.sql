-- SingleStore columnstores cannot change nullability in place. Copy the
-- old schedule into nullable columns, then remove the originals.
ALTER TABLE `development_hackathon_events` ADD COLUMN `submissions_scheduled_start_at` datetime;--> statement-breakpoint
ALTER TABLE `development_hackathon_events` ADD COLUMN `submissions_scheduled_end_at` datetime;--> statement-breakpoint
ALTER TABLE `development_hackathon_events` ADD COLUMN `submissions_actual_start_at` datetime;--> statement-breakpoint
ALTER TABLE `development_hackathon_events` CHANGE `submissions_closed_at` `submissions_actual_end_at`;--> statement-breakpoint
UPDATE `development_hackathon_events`
SET `submissions_scheduled_start_at` = `submissions_start_at`,
    `submissions_scheduled_end_at` = `submissions_end_at`,
    `submissions_actual_start_at` = CASE
      WHEN `submissions_enabled` AND `submissions_start_at` <= UTC_TIMESTAMP()
        AND (`submissions_actual_end_at` IS NULL OR `submissions_actual_end_at` >= `submissions_start_at`)
      THEN `submissions_start_at` END,
    `submissions_actual_end_at` = COALESCE(`submissions_actual_end_at`,
      CASE WHEN `submissions_end_at` <= UTC_TIMESTAMP() THEN `submissions_end_at` END);--> statement-breakpoint
ALTER TABLE `development_hackathon_events` DROP COLUMN `submissions_enabled`;--> statement-breakpoint
ALTER TABLE `development_hackathon_events` DROP COLUMN `submissions_start_at`;--> statement-breakpoint
ALTER TABLE `development_hackathon_events` DROP COLUMN `submissions_end_at`;--> statement-breakpoint
ALTER TABLE `development_hackathon_events` ADD COLUMN `voting_scheduled_start_at` datetime;--> statement-breakpoint
ALTER TABLE `development_hackathon_events` ADD COLUMN `voting_scheduled_end_at` datetime;--> statement-breakpoint
ALTER TABLE `development_hackathon_events` ADD COLUMN `voting_actual_start_at` datetime;--> statement-breakpoint
ALTER TABLE `development_hackathon_events` CHANGE `voting_closed_at` `voting_actual_end_at`;--> statement-breakpoint
UPDATE `development_hackathon_events`
SET `voting_scheduled_start_at` = `voting_start_at`,
    `voting_scheduled_end_at` = `voting_end_at`,
    `voting_actual_start_at` = CASE
      WHEN `voting_enabled` AND `voting_start_at` <= UTC_TIMESTAMP()
        AND (`voting_actual_end_at` IS NULL OR `voting_actual_end_at` >= `voting_start_at`)
      THEN `voting_start_at` END,
    `voting_actual_end_at` = COALESCE(`voting_actual_end_at`,
      CASE WHEN `voting_end_at` <= UTC_TIMESTAMP() THEN `voting_end_at` END);--> statement-breakpoint
ALTER TABLE `development_hackathon_events` DROP COLUMN `voting_enabled`;--> statement-breakpoint
ALTER TABLE `development_hackathon_events` DROP COLUMN `voting_start_at`;--> statement-breakpoint
ALTER TABLE `development_hackathon_events` DROP COLUMN `voting_end_at`;