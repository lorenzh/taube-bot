CREATE TABLE `agents` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`backend` text NOT NULL,
	`model` text,
	`effort` text,
	`working_mode` text NOT NULL,
	`idle_minutes` integer,
	`instruction` text NOT NULL,
	`setup_script` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`last_activity_at` text
);
