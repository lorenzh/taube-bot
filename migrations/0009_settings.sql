CREATE TABLE `server_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`idle_minutes` integer NOT NULL,
	`max_running` integer NOT NULL,
	`memory_per_container_mib` integer NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "server_settings_single_row_check" CHECK("server_settings"."id" = 1),
	CONSTRAINT "server_settings_idle_check" CHECK("server_settings"."idle_minutes" BETWEEN 5 AND 120),
	CONSTRAINT "server_settings_running_check" CHECK("server_settings"."max_running" >= 1),
	CONSTRAINT "server_settings_memory_check" CHECK("server_settings"."memory_per_container_mib" >= 1536 AND "server_settings"."memory_per_container_mib" % 512 = 0)
);
