import { Hono } from "hono";
import type { CreateRetailOrderBody } from "../../shared/retail-goods";
import {
	createRetailOrder,
	getRetailGoodByIdOrSlug,
	listRetailGoods,
	seedRetailGoodsIfEmpty,
} from "../catalog/retail-goods-store";
import { createDb } from "../db";

export const retailRoutes = new Hono<{ Bindings: Env }>();

retailRoutes.get("/goods", async (c) => {
	const db = createDb(c.env.DB);
	await seedRetailGoodsIfEmpty(db);
	const goods = await listRetailGoods(db, { publishedOnly: true });
	return c.json({ goods });
});

retailRoutes.get("/goods/:idOrSlug", async (c) => {
	const db = createDb(c.env.DB);
	await seedRetailGoodsIfEmpty(db);
	const good = await getRetailGoodByIdOrSlug(db, c.req.param("idOrSlug"));
	if (!good || good.status !== "published") {
		return c.json({ error: "goods_not_found" }, 404);
	}
	return c.json({ good });
});

retailRoutes.post("/orders", async (c) => {
	const body = (await c.req.json().catch(() => null)) as CreateRetailOrderBody | null;
	if (!body?.goodsId || !body.quantity) {
		return c.json({ error: "invalid_body" }, 400);
	}
	if (!body.contactName?.trim() || !body.contactEmail?.trim()) {
		return c.json({ error: "contact_required" }, 400);
	}
	const db = createDb(c.env.DB);
	await seedRetailGoodsIfEmpty(db);
	try {
		const order = await createRetailOrder(db, body);
		return c.json({ order });
	} catch (err) {
		const msg = err instanceof Error ? err.message : "order_failed";
		if (msg === "goods_not_available" || msg === "goods_not_found") {
			return c.json({ error: msg }, 404);
		}
		if (msg === "below_moq") {
			return c.json({ error: msg }, 422);
		}
		throw err;
	}
});