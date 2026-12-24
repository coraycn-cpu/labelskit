import { Hono } from "hono";
import { catalogMeta, filterCatalog } from "../catalog/query";
import {
	buildPublishedStyleDetail,
	ensureCatalogReady,
	getStyleByIdOrSlug,
	getSuiteByIdOrSlug,
	getSuiteMemberStyles,
	listPublishedStyles,
	listPublishedSuites,
} from "../catalog/store";
import { listMaterials } from "../catalog/materials-store";
import { createDb } from "../db";

export const catalogRoutes = new Hono<{ Bindings: Env }>();

catalogRoutes.get("/meta", (c) => c.json(catalogMeta));

catalogRoutes.get("/materials", async (c) => {
	const db = createDb(c.env.DB);
	await ensureCatalogReady(db);
	const all = await listMaterials(db);
	return c.json({
		materials: all.filter((m) => m.status === "published"),
	});
});

catalogRoutes.get("/", async (c) => {
	const db = createDb(c.env.DB);
	const category = c.req.query("category") ?? "all";
	const style = c.req.query("style") ?? null;
	const materialType = c.req.query("materialType") ?? null;
	const labelKind = c.req.query("labelKind") ?? null;
	const foldMethod = c.req.query("foldMethod") ?? null;
	const fixMethod = c.req.query("fixMethod") ?? null;
	const installPlacement = c.req.query("installPlacement") ?? null;
	const materialId = c.req.query("materialId") ?? null;
	const garment = c.req.query("garment") ?? null;

	/** One ensure for the request; list* also ensure but share isolate single-flight. */
	await ensureCatalogReady(db);
	const [styles, suites] = await Promise.all([
		listPublishedStyles(db),
		listPublishedSuites(db),
	]);

	return c.json(
		filterCatalog(styles, suites, {
			category,
			style,
			materialType,
			labelKind,
			foldMethod,
			fixMethod,
			installPlacement,
			materialId,
			garment,
		}),
	);
});

catalogRoutes.get("/styles/:idOrSlug", async (c) => {
	const db = createDb(c.env.DB);
	const item = await getStyleByIdOrSlug(db, c.req.param("idOrSlug"));
	if (!item) {
		return c.json({ error: "style_not_found" }, 404);
	}
	return c.json({ style: item, meta: catalogMeta });
});

catalogRoutes.get("/styles/:idOrSlug/detail", async (c) => {
	const db = createDb(c.env.DB);
	const idOrSlug = c.req.param("idOrSlug");
	const item = await getStyleByIdOrSlug(db, idOrSlug);
	if (!item) {
		return c.json({ error: "style_not_found" }, 404);
	}

	const detail = await buildPublishedStyleDetail(db, item);

	return c.json({
		style: item,
		detail,
		meta: catalogMeta,
	});
});

catalogRoutes.get("/suites/:idOrSlug", async (c) => {
	const db = createDb(c.env.DB);
	const item = await getSuiteByIdOrSlug(db, c.req.param("idOrSlug"));
	if (!item) {
		return c.json({ error: "suite_not_found" }, 404);
	}
	return c.json({ suite: item, meta: catalogMeta });
});

catalogRoutes.get("/suites/:idOrSlug/detail", async (c) => {
	const db = createDb(c.env.DB);
	const idOrSlug = c.req.param("idOrSlug");
	const suite = await getSuiteByIdOrSlug(db, idOrSlug);
	if (!suite) {
		return c.json({ error: "suite_not_found" }, 404);
	}
	const members = await getSuiteMemberStyles(db, idOrSlug);
	return c.json({ suite, members, meta: catalogMeta });
});