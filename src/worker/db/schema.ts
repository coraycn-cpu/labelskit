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

/**
 * Editable product-type definitions (四类固定 id，内容由后台维护).
 * New product kinds remain code-only; rows are seeded from code defaults.
 */
export const productTypeDefinitions = sqliteTable(
	"product_type_definitions",
	{
		materialType: text("material_type").primaryKey(),
		definitionJson: text("definition_json").notNull().default("{}"),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" })
			.notNull()
			.default(sql`(unixepoch() * 1000)`),
	},
);

/** Per material type parameter structure (PDR §9.3). */
export const parameterSchemas = sqliteTable(
	"parameter_schemas",
	{
		id: text("id").primaryKey(),
		materialType: text("material_type").notNull(),
		label: text("label").notNull(),
		fieldsJson: text("fields_json").notNull().default("[]"),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" })
			.notNull()
			.default(sql`(unixepoch() * 1000)`),
	},
	(table) => [
		uniqueIndex("parameter_schemas_material_uidx").on(table.materialType),
	],
);

/**
 * 材料（材质）主数据 — 图、可选颜色、成分等说明；可跨同类型复用。
 * 与产品类型并列；后台「材料」菜单维护。
 */
export const materials = sqliteTable(
	"materials",
	{
		id: text("id").primaryKey(),
		slug: text("slug").notNull(),
		name: text("name").notNull(),
		imageAssetKey: text("image_asset_key"),
		colorsJson: text("colors_json").notNull().default("[]"),
		composition: text("composition").notNull().default(""),
		description: text("description").notNull().default(""),
		compatibleProductTypesJson: text("compatible_product_types_json")
			.notNull()
			.default("[]"),
		status: text("status").notNull().default("draft"),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.notNull()
			.default(sql`(unixepoch() * 1000)`),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" })
			.notNull()
			.default(sql`(unixepoch() * 1000)`),
	},
	(table) => [uniqueIndex("materials_slug_uidx").on(table.slug)],
);

/**
 * 空白标（对外展示名；表名 product_templates 历史保留）。
 * 绑定材料 + 四类缝法之一 + 规格数值（sewing_spec_json），含实物案例图位。
 */
export const productTemplates = sqliteTable(
	"product_templates",
	{
		id: text("id").primaryKey(),
		slug: text("slug").notNull(),
		name: text("name").notNull(),
		materialType: text("material_type").notNull(),
		/** FK → materials.id；可空兼容旧行 */
		materialId: text("material_id"),
		styleTagsJson: text("style_tags_json").notNull().default("[]"),
		garmentTypesJson: text("garment_types_json").notNull().default("[]"),
		previewJson: text("preview_json").notNull().default("{}"),
		defaultMaterial: text("default_material").notNull().default(""),
		defaultSize: text("default_size").notNull().default(""),
		defaultFold: text("default_fold").notNull().default(""),
		defaultSewPlacement: text("default_sew_placement").notNull().default(""),
		/** TemplateSewingSpecValues JSON：成品尺寸、折/缝分段、车缝位、示意图 keys */
		sewingSpecJson: text("sewing_spec_json").notNull().default("{}"),
		moq: integer("moq").notNull().default(50),
		referencePriceCents: integer("reference_price_cents").notNull().default(0),
		supportsSuite: integer("supports_suite", { mode: "boolean" })
			.notNull()
			.default(false),
		suiteMaterialsJson: text("suite_materials_json").notNull().default("[]"),
		isPlaceholder: integer("is_placeholder", { mode: "boolean" })
			.notNull()
			.default(false),
		status: text("status").notNull().default("draft"),
		activeVersionId: text("active_version_id"),
		activeVersion: integer("active_version").notNull().default(1),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.notNull()
			.default(sql`(unixepoch() * 1000)`),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" })
			.notNull()
			.default(sql`(unixepoch() * 1000)`),
	},
	(table) => [
		uniqueIndex("product_templates_slug_uidx").on(table.slug),
	],
);

export const templateVersions = sqliteTable("template_versions", {
	id: text("id").primaryKey(),
	templateId: text("template_id")
		.notNull()
		.references(() => productTemplates.id),
	version: integer("version").notNull(),
	status: text("status").notNull().default("draft"),
	changelog: text("changelog").notNull().default(""),
	publishedAt: integer("published_at", { mode: "timestamp_ms" }),
	createdAt: integer("created_at", { mode: "timestamp_ms" })
		.notNull()
		.default(sql`(unixepoch() * 1000)`),
});

export const parameterPresets = sqliteTable("parameter_presets", {
	id: text("id").primaryKey(),
	templateId: text("template_id")
		.notNull()
		.references(() => productTemplates.id),
	versionId: text("version_id")
		.notNull()
		.references(() => templateVersions.id),
	name: text("name").notNull(),
	kind: text("kind").notNull().default("custom"),
	isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
	itemParamsJson: text("item_params_json").notNull().default("{}"),
	displaySize: text("display_size"),
	displayMaterial: text("display_material"),
	sortOrder: integer("sort_order").notNull().default(0),
});

export const templateRelations = sqliteTable("template_relations", {
	id: text("id").primaryKey(),
	templateId: text("template_id")
		.notNull()
		.references(() => productTemplates.id),
	relatedTemplateId: text("related_template_id")
		.notNull()
		.references(() => productTemplates.id),
	materialType: text("material_type").notNull(),
	sortOrder: integer("sort_order").notNull().default(0),
	reason: text("reason").notNull().default(""),
});

/** 常规商品：小辅料、包装等，不走画板与设计产品类型。 */
export const retailGoods = sqliteTable(
	"retail_goods",
	{
		id: text("id").primaryKey(),
		slug: text("slug").notNull(),
		name: text("name").notNull(),
		description: text("description").notNull().default(""),
		category: text("category").notNull().default("accessory"),
		unitPriceCents: integer("unit_price_cents").notNull().default(0),
		moq: integer("moq").notNull().default(1),
		imageAssetKey: text("image_asset_key"),
		sortOrder: integer("sort_order").notNull().default(0),
		status: text("status").notNull().default("draft"),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.notNull()
			.default(sql`(unixepoch() * 1000)`),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" })
			.notNull()
			.default(sql`(unixepoch() * 1000)`),
	},
	(table) => [uniqueIndex("retail_goods_slug_uidx").on(table.slug)],
);

/** 常规商品订单 — 人工确认，不接支付。 */
export const retailOrders = sqliteTable("retail_orders", {
	id: text("id").primaryKey(),
	status: text("status").notNull().default("pending_confirm"),
	linesJson: text("lines_json").notNull().default("[]"),
	totalCents: integer("total_cents").notNull().default(0),
	contactName: text("contact_name").notNull().default(""),
	contactEmail: text("contact_email").notNull().default(""),
	note: text("note").notNull().default(""),
	createdAt: integer("created_at", { mode: "timestamp_ms" })
		.notNull()
		.default(sql`(unixepoch() * 1000)`),
	updatedAt: integer("updated_at", { mode: "timestamp_ms" })
		.notNull()
		.default(sql`(unixepoch() * 1000)`),
});

export const styleSuites = sqliteTable(
	"style_suites",
	{
		id: text("id").primaryKey(),
		slug: text("slug").notNull(),
		name: text("name").notNull(),
		styleTagsJson: text("style_tags_json").notNull().default("[]"),
		garmentTypesJson: text("garment_types_json").notNull().default("[]"),
		previewJson: text("preview_json").notNull().default("{}"),
		materialsJson: text("materials_json").notNull().default("[]"),
		memberTemplateIdsJson: text("member_template_ids_json")
			.notNull()
			.default("[]"),
		moq: integer("moq").notNull().default(50),
		referencePriceLabel: text("reference_price_label")
			.notNull()
			.default("套装参考价"),
		referencePriceCents: integer("reference_price_cents").notNull().default(0),
		status: text("status").notNull().default("draft"),
		createdAt: integer("created_at", { mode: "timestamp_ms" })
			.notNull()
			.default(sql`(unixepoch() * 1000)`),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" })
			.notNull()
			.default(sql`(unixepoch() * 1000)`),
	},
	(table) => [uniqueIndex("style_suites_slug_uidx").on(table.slug)],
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
