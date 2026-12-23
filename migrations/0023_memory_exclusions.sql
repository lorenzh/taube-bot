CREATE TABLE `memory_exclusions` (
	`scope` text NOT NULL,
	`length` integer NOT NULL,
	`digest` text NOT NULL,
	PRIMARY KEY(`scope`, `length`, `digest`)
);
