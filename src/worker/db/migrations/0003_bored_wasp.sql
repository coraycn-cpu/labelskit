CREATE TABLE `parameter_presets` (
	`id` text PRIMARY KEY NOT NULL,
	`template_id` text NOT NULL,
	`version_id` text NOT NULL,
	`name` text NOT NULL,
	`kind` text DEFAULT 'custom' NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`item_params_json` text DEFAULT '{}' NOT NULL,
	`display_size` text,
	`display_material` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`template_id`) REFERENCES `product_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`version_id`) REFERENCES `template_versions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `parameter_schemas` (
	`id` text PRIMARY KEY NOT NULL,
	`material_type` text NOT NULL,
	`label` text NOT NULL,
	`fields_json` text DEFAULT '[]' NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `parameter_schemas_material_uidx` ON `parameter_schemas` (`material_type`);--> statement-breakpoint
CREATE TABLE `product_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`material_type` text NOT NULL,
	`style_tags_json` text DEFAULT '[]' NOT NULL,
	`garment_types_json` text DEFAULT '[]' NOT NULL,
	`preview_json` text DEFAULT '{}' NOT NULL,
	`default_material` text DEFAULT '' NOT NULL,
	`default_size` text DEFAULT '' NOT NULL,
	`default_fold` text DEFAULT '' NOT NULL,
	`default_sew_placement` text DEFAULT '' NOT NULL,
	`moq` integer DEFAULT 50 NOT NULL,
	`reference_price_cents` integer DEFAULT 0 NOT NULL,
	`supports_suite` integer DEFAULT false NOT NULL,
	`suite_materials_json` text DEFAULT '[]' NOT NULL,
	`is_placeholder` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`active_version_id` text,
	`active_version` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `product_templates_slug_uidx` ON `product_templates` (`slug`);--> statement-breakpoint
CREATE TABLE `style_suites` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`style_tags_json` text DEFAULT '[]' NOT NULL,
	`garment_types_json` text DEFAULT '[]' NOT NULL,
	`preview_json` text DEFAULT '{}' NOT NULL,
	`materials_json` text DEFAULT '[]' NOT NULL,
	`member_template_ids_json` text DEFAULT '[]' NOT NULL,
	`moq` integer DEFAULT 50 NOT NULL,
	`reference_price_label` text DEFAULT '套装参考价' NOT NULL,
	`reference_price_cents` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `style_suites_slug_uidx` ON `style_suites` (`slug`);--> statement-breakpoint
CREATE TABLE `template_relations` (
	`id` text PRIMARY KEY NOT NULL,
	`template_id` text NOT NULL,
	`related_template_id` text NOT NULL,
	`material_type` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`template_id`) REFERENCES `product_templates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`related_template_id`) REFERENCES `product_templates`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `template_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`template_id` text NOT NULL,
	`version` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`changelog` text DEFAULT '' NOT NULL,
	`published_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`template_id`) REFERENCES `product_templates`(`id`) ON UPDATE no action ON DELETE no action
);
