CREATE TABLE `mode_changes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`conversation_id` integer NOT NULL,
	`from_mode` text NOT NULL,
	`to_mode` text NOT NULL,
	`event` text NOT NULL,
	`reason` text,
	`user_id` integer,
	`created_at` text NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `mode_changes_created_idx` ON `mode_changes` (`created_at`);