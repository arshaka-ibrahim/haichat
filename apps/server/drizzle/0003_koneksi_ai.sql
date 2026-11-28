CREATE TABLE `llm_connections` (
	`role` text PRIMARY KEY NOT NULL,
	`preset` text NOT NULL,
	`base_url` text NOT NULL,
	`api_key_encrypted` text,
	`model` text NOT NULL,
	`updated_at` text NOT NULL
);
