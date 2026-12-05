CREATE TABLE `__new_development_users` (
	`id` bigint AUTO_INCREMENT NOT NULL,
	`clerk_id` text,
	`first_name` text,
	`last_name` text,
	`email_address` text,
	`username` text,
	`image_url` text,
	`bio` text,
	CONSTRAINT `development_users_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
INSERT INTO `__new_development_users`(`id`, `clerk_id`, `first_name`, `last_name`, `email_address`, `username`, `image_url`, `bio`) SELECT `id`, `clerk_id`, `first_name`, `last_name`, `email_address`, `username`, `image_url`, `bio` FROM `development_users`;--> statement-breakpoint
DROP TABLE `development_users`;--> statement-breakpoint
ALTER TABLE `__new_development_users` RENAME TO `development_users`;--> statement-breakpoint
CREATE INDEX `clerk_id_index` ON `development_users` (`clerk_id`);--> statement-breakpoint
CREATE INDEX `username_index` ON `development_users` (`username`);