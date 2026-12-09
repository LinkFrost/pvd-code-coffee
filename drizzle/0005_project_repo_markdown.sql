ALTER TABLE `development_projects` CHANGE `github_url` `repo_url`;--> statement-breakpoint
DROP INDEX `github_id_index` ON `development_projects`;--> statement-breakpoint
ALTER TABLE `development_projects` DROP `github_id`;--> statement-breakpoint
ALTER TABLE `development_projects` ADD `include_readme` boolean NOT NULL DEFAULT false;