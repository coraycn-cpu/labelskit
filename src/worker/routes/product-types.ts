import { Hono } from "hono";
import { buildProductTypesApiPayload } from "../catalog/product-types-store";
import { createDb } from "../db";

export const productTypeRoutes = new Hono<{ Bindings: Env }>();

productTypeRoutes.get("/", async (c) => {
	const db = createDb(c.env.DB);
	return c.json(await buildProductTypesApiPayload(db));
});