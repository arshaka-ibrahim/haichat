CREATE TABLE `carts` (
	`conversation_id` integer PRIMARY KEY NOT NULL,
	`items` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE cascade
);
