-- Hand-written fixture: the first statement works, the second fails because the table does not exist.
ALTER TABLE `notes` ADD `pinned` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
INSERT INTO `missing_table` (`id`) VALUES (1);
