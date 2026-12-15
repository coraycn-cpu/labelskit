CREATE TABLE `retail_goods` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`category` text DEFAULT 'accessory' NOT NULL,
	`unit_price_cents` integer DEFAULT 0 NOT NULL,
	`moq` integer DEFAULT 1 NOT NULL,
	`image_asset_key` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `retail_goods_slug_uidx` ON `retail_goods` (`slug`);
--> statement-breakpoint
CREATE TABLE `retail_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`status` text DEFAULT 'pending_confirm' NOT NULL,
	`lines_json` text DEFAULT '[]' NOT NULL,
	`total_cents` integer DEFAULT 0 NOT NULL,
	`contact_name` text DEFAULT '' NOT NULL,
	`contact_email` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);