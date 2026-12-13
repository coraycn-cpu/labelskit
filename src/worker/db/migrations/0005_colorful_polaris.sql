CREATE TABLE `materials` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`image_asset_key` text,
	`colors_json` text DEFAULT '[]' NOT NULL,
	`composition` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`compatible_product_types_json` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `materials_slug_uidx` ON `materials` (`slug`);--> statement-breakpoint
ALTER TABLE `product_templates` ADD `material_id` text;--> statement-breakpoint
ALTER TABLE `product_templates` ADD `sewing_spec_json` text DEFAULT '{}' NOT NULL;