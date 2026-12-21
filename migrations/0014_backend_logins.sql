CREATE TABLE `backend_logins` (
	`backend` text PRIMARY KEY NOT NULL,
	`sealed` blob,
	`last_success` text,
	`last_failure` text,
	`mode` text,
	`preferred` integer DEFAULT false NOT NULL,
	`state` text DEFAULT 'unknown' NOT NULL,
	`modes` text DEFAULT '[]' NOT NULL,
	`models` text DEFAULT '[]' NOT NULL,
	`efforts` text DEFAULT '[]' NOT NULL
);
