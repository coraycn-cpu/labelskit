import { Hono } from "hono";
import { buildCodeFallbackProductTypesPayload } from "../../shared/product-types";
import { buildProductTypesApiPayload } from "../catalog/product-types-store";
import { createDb } from "../db";

export const productTypeRoutes = new Hono<{ Bindings: Env }>();

productTypeRoutes.get("/", async (c) => {
	const db = createDb(c.env.DB);
	try {
		return c.json(await buildProductTypesApiPayload(db));
	} catch (err) {
		console.error("GET /api/product-types failed", err);
		return c.json(buildCodeFallbackProductTypesPayload());
	}
});