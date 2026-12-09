CREATE TABLE `__new_development_news_posts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` bigint NOT NULL,
	`last_edited_by_user_id` bigint NOT NULL,
	`title` text NOT NULL,
	`category` text NOT NULL DEFAULT 'News',
	`short_description` text NOT NULL,
	`content` text NOT NULL,
	`status` text NOT NULL DEFAULT 'unpublished',
	`created_on` timestamp NOT NULL,
	`updated_on` timestamp NOT NULL,
	CONSTRAINT `development_news_posts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
INSERT INTO `__new_development_news_posts`(`id`, `user_id`, `last_edited_by_user_id`, `title`, `category`, `short_description`, `content`, `status`, `created_on`, `updated_on`) SELECT `id`, `user_id`, `user_id`, `title`, `category`, `short_description`, `content`, `status`, `created_on`, `updated_on` FROM `development_news_posts`;--> statement-breakpoint
DROP TABLE `development_news_posts`;--> statement-breakpoint
ALTER TABLE `__new_development_news_posts` RENAME TO `development_news_posts`;--> statement-breakpoint
CREATE INDEX `user_id_index` ON `development_news_posts` (`user_id`);--> statement-breakpoint
CREATE INDEX `news_title_index` ON `development_news_posts` (`title`);--> statement-breakpoint
CREATE INDEX `status_index` ON `development_news_posts` (`status`);--> statement-breakpoint
CREATE INDEX `updated_on_index` ON `development_news_posts` (`updated_on`);