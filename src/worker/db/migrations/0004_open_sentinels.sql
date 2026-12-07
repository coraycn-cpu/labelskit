CREATE TABLE `product_type_definitions` (
	`material_type` text PRIMARY KEY NOT NULL,
	`definition_json` text DEFAULT '{}' NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
