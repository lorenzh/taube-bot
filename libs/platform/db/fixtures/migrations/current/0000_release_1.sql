CREATE TABLE `note_tags` (
	`id` integer PRIMARY KEY NOT NULL,
	`note_id` integer NOT NULL,
	`label` text NOT NULL,
	FOREIGN KEY (`note_id`) REFERENCES `notes`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `notes` (
	`id` integer PRIMARY KEY NOT NULL,
	`body` text NOT NULL
);
