import { Hono } from "hono";
import { buildStyleDetail } from "../catalog/detail";
import {
	catalogMeta,
	getStyleByIdOrSlug,
	getSuiteByIdOrSlug,
	listCatalog,
} from "../catalog/query";

export const catalogRoutes = new Hono<{ Bindings: Env }>();

catalogRoutes.get("/meta", (c) => c.json(catalogMeta));

catalogRoutes.get("/", (c) => {
	const category = c.req.query("category") ?? "all";
	const style = c.req.query("style") ?? null;
	const materialType = c.req.query("materialType") ?? null;
	const garment = c.req.query("garment") ?? null;

	return c.json(
		listCatalog({
			category,
			style,
			materialType,
			garment,
		}),
	);
});

catalogRoutes.get("/styles/:idOrSlug", (c) => {
	const item = getStyleByIdOrSlug(c.req.param("idOrSlug"));
	if (!item) {
		return c.json({ error: "style_not_found" }, 404);
	}
	return c.json({ style: item, meta: catalogMeta });
});

catalogRoutes.get("/styles/:idOrSlug/detail", (c) => {
	const item = getStyleByIdOrSlug(c.req.param("idOrSlug"));
	if (!item) {
		return c.json({ error: "style_not_found" }, 404);
	}
	const detail = buildStyleDetail(item);
	return c.json({
		style: item,
		detail,
		meta: catalogMeta,
	});
});

catalogRoutes.get("/suites/:idOrSlug", (c) => {
	const item = getSuiteByIdOrSlug(c.req.param("idOrSlug"));
	if (!item) {
		return c.json({ error: "suite_not_found" }, 404);
	}
	return c.json({ suite: item, meta: catalogMeta });
});
