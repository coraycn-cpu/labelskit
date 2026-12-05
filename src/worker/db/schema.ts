import { sql } from "drizzle-orm";
import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/**
 * Phase 0 placeholder schema — enough to record templates, projects,
 * material items, and user state. No Phase 1+ domain logic here.
 */

export const users = sqliteTable("users", {
	id: text("id").primaryKey(),
	email: text("email"),
	displayName: text("display_name"),
	role: text("role").notNull().default("customer"),
	createdAt: integer("created_at", { mode: "timestamp_ms" })
		.notNull()
		.default(sql`(unixepoch() * 1000)`),
	updatedAt: integer("updated_at", { mode: "timestamp_ms" })
		.notNull()
		.default(sql`(unixepoch() * 1000)`),
});

export const templates = sqliteTable(
	"templates",
	{
		id: text("id").primaryKey(),
		slug: text("slug").notNull(),
		name: text("name").notNull(),
		materialType: text("material_type").notNull(),
		status: text("status").notNull().default("draft"),
		defaultParamsJson: text("default_params_json").notNull().default("{}"),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.notNull()
			.default(sql`(unixepoch() * 1000)`),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" })
			.notNull()
			.default(sql`(unixepoch() * 1000)`),
	},
	(table) => [uniqueIndex("templates_slug_uidx").on(table.slug)],
);

export const projects = sqliteTable("projects", {
	id: text("id").primaryKey(),
	userId: text("user_id").references(() => users.id),
	name: text("name").notNull(),
	/** Shared brand / style context (DesignProject). */
	contextJson: text("context_json").notNull().default("{}"),
	status: text("status").notNull().default("draft"),
	createdAt: integer("created_at", { mode: "timestamp_ms" })
		.notNull()
		.default(sql`(unixepoch() * 1000)`),
	updatedAt: integer("updated_at", { mode: "timestamp_ms" })
		.notNull()
		.default(sql`(unixepoch() * 1000)`),
});

/** DesignItem / material line inside a project. */
export const designItems = sqliteTable("design_items", {
	id: text("id").primaryKey(),
	projectId: text("project_id")
		.notNull()
		.references(() => projects.id),
	templateId: text("template_id").references(() => templates.id),
	/** template | custom | upload | duplicated */
	source: text("source").notNull().default("template"),
	materialType: text("material_type").notNull(),
	name: text("name").notNull(),
	paramsJson: text("params_json").notNull().default("{}"),
	contentJson: text("content_json").notNull().default("{}"),
	status: text("status").notNull().default("draft"),
	sortOrder: integer("sort_order").notNull().default(0),
	createdAt: integer("created_at", { mode: "timestamp_ms" })
		.notNull()
		.default(sql`(unixepoch() * 1000)`),
	updatedAt: integer("updated_at", { mode: "timestamp_ms" })
		.notNull()
		.default(sql`(unixepoch() * 1000)`),
});

/** Lightweight per-user key/value state (prefs, last project, etc.). */
export const userState = sqliteTable(
	"user_state",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => users.id),
		key: text("key").notNull(),
		valueJson: text("value_json").notNull().default("{}"),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" })
			.notNull()
			.default(sql`(unixepoch() * 1000)`),
	},
	(table) => [uniqueIndex("user_state_user_key_uidx").on(table.userId, table.key)],
);
