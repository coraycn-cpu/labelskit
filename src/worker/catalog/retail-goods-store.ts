import { desc, eq, sql } from "drizzle-orm";
import type {
	CreateRetailOrderBody,
	RetailGoodCategory,
	RetailGoodRecord,
	RetailGoodWritableBody,
	RetailOrderRecord,
	RetailOrderStatus,
} from "../../shared/retail-goods";
import type { Db } from "../db";
import { schema } from "../db";

function parseJson<T>(raw: string, fallback: T): T {
	try {
		return JSON.parse(raw) as T;
	} catch {
		return fallback;
	}
}

function msToIso(ms: number | Date): string {
	const d = ms instanceof Date ? ms : new Date(ms);
	return d.toISOString();
}

function slugify(name: string): string {
	const base = name
		.trim()
		.toLowerCase()
		.replace(/[^\w\u4e00-\u9fff-]+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "");
	return base.slice(0, 64) || `goods-${crypto.randomUUID().slice(0, 8)}`;
}

function newId(prefix: string): string {
	return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function rowToGood(row: typeof schema.retailGoods.$inferSelect): RetailGoodRecord {
	return {
		id: row.id,
		slug: row.slug,
		name: row.name,
		description: row.description,
		category: row.category as RetailGoodCategory,
		unitPriceCents: row.unitPriceCents,
		moq: row.moq,
		imageAssetKey: row.imageAssetKey,
		sortOrder: row.sortOrder,
		status: row.status === "published" ? "published" : "draft",
		createdAt: msToIso(row.createdAt),
		updatedAt: msToIso(row.updatedAt),
	};
}

function rowToOrder(row: typeof schema.retailOrders.$inferSelect): RetailOrderRecord {
	return {
		id: row.id,
		status: row.status as RetailOrderStatus,
		lines: parseJson(row.linesJson, []),
		totalCents: row.totalCents,
		contactName: row.contactName,
		contactEmail: row.contactEmail,
		note: row.note,
		createdAt: msToIso(row.createdAt),
		updatedAt: msToIso(row.updatedAt),
	};
}

let retailTablesReady = false;

export async function ensureRetailTables(db: Db): Promise<void> {
	if (retailTablesReady) return;
	await db.run(sql`
		CREATE TABLE IF NOT EXISTS retail_goods (
			id text PRIMARY KEY NOT NULL,
			slug text NOT NULL,
			name text NOT NULL,
			description text DEFAULT '' NOT NULL,
			category text DEFAULT 'accessory' NOT NULL,
			unit_price_cents integer DEFAULT 0 NOT NULL,
			moq integer DEFAULT 1 NOT NULL,
			image_asset_key text,
			sort_order integer DEFAULT 0 NOT NULL,
			status text DEFAULT 'draft' NOT NULL,
			created_at integer DEFAULT (unixepoch() * 1000) NOT NULL,
			updated_at integer DEFAULT (unixepoch() * 1000) NOT NULL
		)
	`);
	await db.run(sql`
		CREATE UNIQUE INDEX IF NOT EXISTS retail_goods_slug_uidx ON retail_goods (slug)
	`);
	await db.run(sql`
		CREATE TABLE IF NOT EXISTS retail_orders (
			id text PRIMARY KEY NOT NULL,
			status text DEFAULT 'pending_confirm' NOT NULL,
			lines_json text DEFAULT '[]' NOT NULL,
			total_cents integer DEFAULT 0 NOT NULL,
			contact_name text DEFAULT '' NOT NULL,
			contact_email text DEFAULT '' NOT NULL,
			note text DEFAULT '' NOT NULL,
			created_at integer DEFAULT (unixepoch() * 1000) NOT NULL,
			updated_at integer DEFAULT (unixepoch() * 1000) NOT NULL
		)
	`);
	retailTablesReady = true;
}

const retailSeed: Omit<RetailGoodRecord, "createdAt" | "updatedAt">[] = [
	{
		id: "rg-poly-bag",
		slug: "universal-poly-bag",
		name: "通用OPP包装袋",
		description: "半透明 OPP 平口袋，适用于吊牌与小型辅料出货；按包计价。",
		category: "packaging",
		unitPriceCents: 850,
		moq: 100,
		imageAssetKey: null,
		sortOrder: 10,
		status: "published",
	},
	{
		id: "rg-cord-lock",
		slug: "nylon-cord-lock",
		name: "尼龙绳扣",
		description: "外套/工装常用绳扣，黑/白两色可选（下单备注）。",
		category: "accessory",
		unitPriceCents: 120,
		moq: 500,
		imageAssetKey: null,
		sortOrder: 20,
		status: "published",
	},
	{
		id: "rg-woven-tag",
		slug: "generic-woven-loop",
		name: "通用织带耳仔",
		description: "现货织带耳仔，不做花型定制；适合加挂吊牌。",
		category: "accessory",
		unitPriceCents: 95,
		moq: 1000,
		imageAssetKey: null,
		sortOrder: 30,
		status: "published",
	},
];

export async function seedRetailGoodsIfEmpty(db: Db): Promise<void> {
	await ensureRetailTables(db);
	const existing = await db.select({ id: schema.retailGoods.id }).from(schema.retailGoods).all();
	if (existing.length > 0) return;
	const now = new Date();
	for (const g of retailSeed) {
		await db.insert(schema.retailGoods).values({
			id: g.id,
			slug: g.slug,
			name: g.name,
			description: g.description,
			category: g.category,
			unitPriceCents: g.unitPriceCents,
			moq: g.moq,
			imageAssetKey: g.imageAssetKey,
			sortOrder: g.sortOrder,
			status: g.status,
			createdAt: now,
			updatedAt: now,
		});
	}
}

export async function listRetailGoods(
	db: Db,
	opts?: { publishedOnly?: boolean },
): Promise<RetailGoodRecord[]> {
	await ensureRetailTables(db);
	const rows = await db
		.select()
		.from(schema.retailGoods)
		.orderBy(schema.retailGoods.sortOrder, schema.retailGoods.name);
	const filtered = opts?.publishedOnly
		? rows.filter((r) => r.status === "published")
		: rows;
	return filtered.map(rowToGood);
}

export async function getRetailGoodByIdOrSlug(
	db: Db,
	idOrSlug: string,
): Promise<RetailGoodRecord | null> {
	await ensureRetailTables(db);
	const row =
		(await db
			.select()
			.from(schema.retailGoods)
			.where(eq(schema.retailGoods.id, idOrSlug))
			.get()) ??
		(await db
			.select()
			.from(schema.retailGoods)
			.where(eq(schema.retailGoods.slug, idOrSlug))
			.get());
	return row ? rowToGood(row) : null;
}

function isUniqueConstraintError(err: unknown): boolean {
	return /UNIQUE constraint failed/i.test(String(err instanceof Error ? err.message : err));
}

export async function createRetailGood(
	db: Db,
	body: RetailGoodWritableBody,
): Promise<RetailGoodRecord> {
	await ensureRetailTables(db);
	const now = new Date();
	const id = newId("rg");
	if (!body.name?.trim()) throw new Error("name_required");
	const slug = (body.slug?.trim() || slugify(body.name)).slice(0, 64);
	const row = {
		id,
		slug,
		name: body.name.trim(),
		description: body.description?.trim() ?? "",
		category: body.category ?? "accessory",
		unitPriceCents: Math.max(0, body.unitPriceCents ?? 0),
		moq: Math.max(1, body.moq ?? 1),
		imageAssetKey: body.imageAssetKey ?? null,
		sortOrder: body.sortOrder ?? 0,
		status: body.status ?? "draft",
		createdAt: now,
		updatedAt: now,
	};
	try {
		await db.insert(schema.retailGoods).values(row);
	} catch (err) {
		if (isUniqueConstraintError(err)) throw new Error("slug_already_exists");
		throw err;
	}
	return rowToGood(row);
}

export async function updateRetailGood(
	db: Db,
	id: string,
	body: RetailGoodWritableBody,
): Promise<RetailGoodRecord | null> {
	await ensureRetailTables(db);
	const existing = await db
		.select()
		.from(schema.retailGoods)
		.where(eq(schema.retailGoods.id, id))
		.get();
	if (!existing) return null;
	const patch: Partial<typeof schema.retailGoods.$inferInsert> = {
		updatedAt: new Date(),
	};
	if (body.name != null) patch.name = body.name.trim();
	if (body.slug != null) {
		const trimmedSlug = body.slug.trim();
		patch.slug = (trimmedSlug || slugify(body.name?.trim() || existing.name)).slice(0, 64);
	}
	if (body.description != null) patch.description = body.description.trim();
	if (body.category != null) patch.category = body.category;
	if (body.unitPriceCents != null) {
		patch.unitPriceCents = Math.max(0, body.unitPriceCents);
	}
	if (body.moq != null) patch.moq = Math.max(1, body.moq);
	if (body.imageAssetKey !== undefined) patch.imageAssetKey = body.imageAssetKey;
	if (body.sortOrder != null) patch.sortOrder = body.sortOrder;
	if (body.status != null) patch.status = body.status;
	try {
		await db.update(schema.retailGoods).set(patch).where(eq(schema.retailGoods.id, id));
	} catch (err) {
		if (isUniqueConstraintError(err)) throw new Error("slug_already_exists");
		throw err;
	}
	const next = await db
		.select()
		.from(schema.retailGoods)
		.where(eq(schema.retailGoods.id, id))
		.get();
	return next ? rowToGood(next) : null;
}

export async function deleteRetailGood(db: Db, id: string): Promise<boolean> {
	await ensureRetailTables(db);
	const existing = await db
		.select({ id: schema.retailGoods.id })
		.from(schema.retailGoods)
		.where(eq(schema.retailGoods.id, id))
		.get();
	if (!existing) return false;
	await db.delete(schema.retailGoods).where(eq(schema.retailGoods.id, id));
	return true;
}

function sanitizeFileName(name: string): string {
	return name.replace(/[^\w.\-()+\u4e00-\u9fff]/g, "_").slice(0, 120);
}

export async function uploadRetailGoodImage(
	db: Db,
	env: Env,
	goodsId: string,
	file: File,
): Promise<RetailGoodRecord> {
	await ensureRetailTables(db);
	const good = await getRetailGoodByIdOrSlug(db, goodsId);
	if (!good) throw new Error("goods_not_found");
	if (!env.FILES) throw new Error("files_binding_missing");
	const type = file.type || "application/octet-stream";
	if (!type.startsWith("image/")) throw new Error("image_required");
	const safeName = sanitizeFileName(file.name || "image.png");
	const assetKey = `retail-goods/${goodsId}/${crypto.randomUUID()}-${safeName}`;
	await env.FILES.put(assetKey, file.stream(), {
		httpMetadata: { contentType: type },
	});
	return (await updateRetailGood(db, goodsId, { imageAssetKey: assetKey }))!;
}

export async function createRetailOrder(
	db: Db,
	body: CreateRetailOrderBody,
): Promise<RetailOrderRecord> {
	await ensureRetailTables(db);
	const good = await getRetailGoodByIdOrSlug(db, body.goodsId);
	if (!good || good.status !== "published") {
		throw new Error("goods_not_available");
	}
	const quantity = Math.max(1, Math.floor(body.quantity) || 1);
	if (quantity < good.moq) {
		throw new Error("below_moq");
	}
	const lineTotal = good.unitPriceCents * quantity;
	const now = new Date();
	const id = newId("ro");
	const lines = [
		{
			goodsId: good.id,
			goodsName: good.name,
			goodsSlug: good.slug,
			quantity,
			unitPriceCents: good.unitPriceCents,
			lineTotalCents: lineTotal,
		},
	];
	const row = {
		id,
		status: "pending_confirm" as const,
		linesJson: JSON.stringify(lines),
		totalCents: lineTotal,
		contactName: body.contactName?.trim() ?? "",
		contactEmail: body.contactEmail?.trim() ?? "",
		note: body.note?.trim() ?? "",
		createdAt: now,
		updatedAt: now,
	};
	await db.insert(schema.retailOrders).values(row);
	return rowToOrder(row);
}

export async function listRetailOrders(db: Db, limit = 50): Promise<RetailOrderRecord[]> {
	await ensureRetailTables(db);
	const cap = Math.min(100, Math.max(1, limit));
	const rows = await db
		.select()
		.from(schema.retailOrders)
		.orderBy(desc(schema.retailOrders.createdAt))
		.limit(cap);
	return rows.map(rowToOrder);
}

export async function patchRetailOrderStatus(
	db: Db,
	id: string,
	status: RetailOrderStatus,
): Promise<RetailOrderRecord | null> {
	await ensureRetailTables(db);
	const existing = await db
		.select()
		.from(schema.retailOrders)
		.where(eq(schema.retailOrders.id, id))
		.get();
	if (!existing) return null;
	await db
		.update(schema.retailOrders)
		.set({ status, updatedAt: new Date() })
		.where(eq(schema.retailOrders.id, id));
	const next = await db
		.select()
		.from(schema.retailOrders)
		.where(eq(schema.retailOrders.id, id))
		.get();
	return next ? rowToOrder(next) : null;
}