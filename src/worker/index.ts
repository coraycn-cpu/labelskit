import { Hono } from "hono";
import { createDb, schema } from "./db";
import { catalogRoutes } from "./routes/catalog";
import { aiRoutes } from "./routes/ai";
import { projectRoutes } from "./routes/projects";
import { adminRoutes } from "./routes/admin";
import { productTypeRoutes } from "./routes/product-types";
import { fileRoutes } from "./routes/files";
import { retailRoutes } from "./routes/retail";

const app = new Hono<{ Bindings: Env }>();

app.get("/api/health", (c) =>
	c.json({
		ok: true,
		service: "labelskit",
		env: c.env.APP_ENV,
		version: c.env.APP_VERSION,
	}),
);

app.get("/api/meta", (c) =>
	c.json({
		phase: 8,
		bindings: {
			db: Boolean(c.env.DB),
			files: Boolean(c.env.FILES),
			kv: Boolean(c.env.KV),
		},
		tables: [
			"users",
			"templates",
			"product_templates",
			"template_versions",
			"parameter_schemas",
			"parameter_presets",
			"template_relations",
			"style_suites",
			"projects",
			"design_items",
			"user_state",
		] as const,
		catalog: {
			source: "d1",
			routes: [
				"/api/catalog",
				"/api/catalog/meta",
				"/api/catalog/styles/:idOrSlug",
				"/api/catalog/styles/:idOrSlug/detail",
				"/api/catalog/suites/:idOrSlug",
			],
		},
		adminRoutes: [
			"/api/admin/templates",
			"/api/admin/templates/:id",
			"/api/admin/templates/:id/publish",
			"/api/admin/schemas",
			"/api/admin/product-types",
			"/api/admin/product-types/:materialType",
			"/api/admin/suites",
		],
		productTypeRoutes: ["/api/product-types"],
		projectRoutes: [
			"/api/projects",
			"/api/projects/from-detail",
			"/api/projects/from-custom",
			"/api/projects/from-upload",
			"/api/projects/:projectId/copy",
			"/api/projects/:projectId/items",
			"/api/projects/:projectId/items/:itemId/upload",
			"/api/projects/:projectId/items/:itemId/upload/confirm",
			"/api/projects/:projectId/items/:itemId/param-images/:paramKey",
			"/api/files/*",
			"/api/projects/:projectId/items/:itemId/content",
			"/api/projects/:projectId/items/:itemId",
			"/api/projects/:projectId/quote",
			"/api/projects/:projectId/work-orders",
			"/api/projects/:projectId/export",
			"/api/projects/:projectId/submit",
			"/api/projects/:projectId",
		],
		aiRoutes: ["/api/ai/assist"],
	}),
);

/** Smoke endpoint: counts placeholder rows (empty until seeded in later phases). */
app.get("/api/schema-smoke", async (c) => {
	const db = createDb(c.env.DB);
	const [users, templates, projects, items, states] = await Promise.all([
		db.select({ id: schema.users.id }).from(schema.users).limit(1),
		db.select({ id: schema.templates.id }).from(schema.templates).limit(1),
		db.select({ id: schema.projects.id }).from(schema.projects).limit(1),
		db.select({ id: schema.designItems.id }).from(schema.designItems).limit(1),
		db.select({ id: schema.userState.id }).from(schema.userState).limit(1),
	]);

	return c.json({
		ok: true,
		reachable: {
			users: users.length >= 0,
			templates: templates.length >= 0,
			projects: projects.length >= 0,
			designItems: items.length >= 0,
			userState: states.length >= 0,
		},
	});
});

app.route("/api/catalog", catalogRoutes);
app.route("/api/projects", projectRoutes);
app.route("/api/ai", aiRoutes);
app.route("/api/admin", adminRoutes);
app.route("/api/product-types", productTypeRoutes);
app.route("/api/files", fileRoutes);
app.route("/api/retail", retailRoutes);

export default app;
