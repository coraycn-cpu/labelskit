import { and, eq, sql } from "drizzle-orm";
import {
	isProductTypeId,
	migrateLegacyMaterialType,
	type MaterialType,
} from "../../shared/catalog";
import {
	DEFAULT_MATERIAL_IMAGE_KEYS,
	type MaterialColorOption,
	type MaterialRecord,
	type MaterialWritableBody,
} from "../../shared/materials";
import type { Db } from "../db";
import { schema } from "../db";
import { STANDARD_WOVEN_MATERIAL_SEEDS } from "../../shared/woven-taxonomy";
import { MVP_MATERIALS } from "./seed";
import { materialSeed } from "./seed";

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
	return base.slice(0, 64) || `material-${crypto.randomUUID().slice(0, 8)}`;
}

export function rowToMaterial(
	row: typeof schema.materials.$inferSelect,
): MaterialRecord {
	const types = parseJson<string[]>(row.compatibleProductTypesJson, []).map(
		(t) => migrateLegacyMaterialType(t),
	);
	return {
		id: row.id,
		slug: row.slug,
		name: row.name,
		imageAssetKey: row.imageAssetKey,
		colors: parseJson<MaterialColorOption[]>(row.colorsJson, []),
		composition: row.composition,
		description: row.description,
		compatibleProductTypes: types,
		status: row.status === "published" ? "published" : "draft",
		createdAt: msToIso(row.createdAt),
		updatedAt: msToIso(row.updatedAt),
	};
}

/** Isolate-local: skip repeated CREATE TABLE/INDEX on warm requests. */
let materialsTableReady = false;

export async function ensureMaterialsTable(db: Db): Promise<void> {
	if (materialsTableReady) return;
	await db.run(sql`
		CREATE TABLE IF NOT EXISTS materials (
			id text PRIMARY KEY NOT NULL,
			slug text NOT NULL,
			name text NOT NULL,
			image_asset_key text,
			colors_json text DEFAULT '[]' NOT NULL,
			composition text DEFAULT '' NOT NULL,
			description text DEFAULT '' NOT NULL,
			compatible_product_types_json text DEFAULT '[]' NOT NULL,
			status text DEFAULT 'draft' NOT NULL,
			created_at integer DEFAULT (unixepoch() * 1000) NOT NULL,
			updated_at integer DEFAULT (unixepoch() * 1000) NOT NULL
		)
	`);
	await db.run(sql`
		CREATE UNIQUE INDEX IF NOT EXISTS materials_slug_uidx ON materials (slug)
	`);
	materialsTableReady = true;
}

/** Isolate-local: skip repeated backfill UPDATEs on warm requests. */
let materialImagesBackfilled = false;

export async function ensureStandardWovenMaterials(db: Db): Promise<void> {
	await ensureMaterialsTable(db);
	const now = Date.now();
	for (const seed of STANDARD_WOVEN_MATERIAL_SEEDS) {
		const row = await db
			.select()
			.from(schema.materials)
			.where(eq(schema.materials.id, seed.id))
			.get();
		if (row) continue;
		await db.insert(schema.materials).values({
			id: seed.id,
			slug: seed.slug,
			name: seed.name,
			imageAssetKey: DEFAULT_MATERIAL_IMAGE_KEYS[seed.id] ?? null,
			colorsJson: JSON.stringify([
				{ id: "natural", label: "本白", swatch: "#f5f2eb" },
			]),
			composition: seed.composition,
			description: seed.description,
			compatibleProductTypesJson: JSON.stringify(MVP_MATERIALS),
			status: "published",
			createdAt: new Date(now),
			updatedAt: new Date(now),
		});
	}
	if (!materialImagesBackfilled) {
		for (const [id, imageAssetKey] of Object.entries(DEFAULT_MATERIAL_IMAGE_KEYS)) {
			await db
				.update(schema.materials)
				.set({
					imageAssetKey,
					updatedAt: new Date(now),
				})
				.where(
					and(
						eq(schema.materials.id, id),
						sql`(${schema.materials.imageAssetKey} IS NULL OR ${schema.materials.imageAssetKey} = '')`,
					),
				);
		}
		materialImagesBackfilled = true;
	}
}

export async function seedMaterialsIfEmpty(db: Db): Promise<void> {
	await ensureMaterialsTable(db);
	await ensureStandardWovenMaterials(db);
	const existing = await db.select().from(schema.materials).all();
	if (existing.length > 0) return;
	for (const m of materialSeed) {
		await db.insert(schema.materials).values({
			id: m.id,
			slug: m.slug,
			name: m.name,
			imageAssetKey: m.imageAssetKey,
			colorsJson: JSON.stringify(m.colors),
			composition: m.composition,
			description: m.description,
			compatibleProductTypesJson: JSON.stringify(m.compatibleProductTypes),
			status: m.status,
		});
	}
}

export async function listMaterials(db: Db): Promise<MaterialRecord[]> {
	await ensureStandardWovenMaterials(db);
	const rows = await db.select().from(schema.materials).all();
	return rows.map(rowToMaterial);
}

export async function getMaterial(
	db: Db,
	id: string,
): Promise<MaterialRecord | null> {
	await ensureMaterialsTable(db);
	const row = await db
		.select()
		.from(schema.materials)
		.where(eq(schema.materials.id, id))
		.get();
	return row ? rowToMaterial(row) : null;
}

function normalizeBody(body: MaterialWritableBody): {
	name: string;
	slug: string;
	imageAssetKey: string | null;
	colors: MaterialColorOption[];
	composition: string;
	description: string;
	compatibleProductTypes: MaterialType[];
	status: "draft" | "published";
} {
	const name = body.name?.trim() ?? "";
	const compatible = (body.compatibleProductTypes ?? [])
		.map((t) => (typeof t === "string" ? t : ""))
		.filter(isProductTypeId);
	return {
		name,
		slug: (body.slug?.trim() || slugify(name)).slice(0, 80),
		imageAssetKey: body.imageAssetKey ?? null,
		colors: Array.isArray(body.colors) ? body.colors : [],
		composition: body.composition?.trim() ?? "",
		description: body.description?.trim() ?? "",
		compatibleProductTypes: compatible,
		status: body.status === "published" ? "published" : "draft",
	};
}

export async function createMaterial(
	db: Db,
	body: MaterialWritableBody,
): Promise<MaterialRecord> {
	await ensureMaterialsTable(db);
	const n = normalizeBody(body);
	if (!n.name) throw new Error("name_required");
	const id = `mat-${crypto.randomUUID().slice(0, 8)}`;
	await db.insert(schema.materials).values({
		id,
		slug: n.slug,
		name: n.name,
		imageAssetKey: n.imageAssetKey,
		colorsJson: JSON.stringify(n.colors),
		composition: n.composition,
		description: n.description,
		compatibleProductTypesJson: JSON.stringify(n.compatibleProductTypes),
		status: n.status,
	});
	const created = await getMaterial(db, id);
	if (!created) throw new Error("material_create_failed");
	return created;
}

export async function updateMaterial(
	db: Db,
	id: string,
	body: MaterialWritableBody,
): Promise<MaterialRecord> {
	await ensureMaterialsTable(db);
	const existing = await getMaterial(db, id);
	if (!existing) throw new Error("material_not_found");
	const n = normalizeBody({
		...existing,
		...body,
		name: body.name ?? existing.name,
	});
	if (!n.name) throw new Error("name_required");
	await db
		.update(schema.materials)
		.set({
			slug: n.slug,
			name: n.name,
			imageAssetKey: n.imageAssetKey,
			colorsJson: JSON.stringify(n.colors),
			composition: n.composition,
			description: n.description,
			compatibleProductTypesJson: JSON.stringify(n.compatibleProductTypes),
			status: n.status,
			updatedAt: new Date(),
		})
		.where(eq(schema.materials.id, id));
	const updated = await getMaterial(db, id);
	if (!updated) throw new Error("material_update_failed");
	return updated;
}

export async function deleteMaterial(db: Db, id: string): Promise<void> {
	await ensureMaterialsTable(db);
	await db.delete(schema.materials).where(eq(schema.materials.id, id));
}

function sanitizeFileName(name: string): string {
	return name.replace(/[^\w.\-()+\u4e00-\u9fff]/g, "_").slice(0, 120);
}

export async function uploadMaterialImage(
	db: Db,
	env: Env,
	materialId: string,
	file: File,
): Promise<MaterialRecord> {
	await ensureMaterialsTable(db);
	const existing = await getMaterial(db, materialId);
	if (!existing) throw new Error("material_not_found");
	if (!env.FILES) throw new Error("files_binding_missing");
	const type = file.type || "application/octet-stream";
	if (!type.startsWith("image/")) throw new Error("image_required");
	const safeName = sanitizeFileName(file.name || "material.png");
	const assetKey = `materials/${materialId}/${crypto.randomUUID()}-${safeName}`;
	await env.FILES.put(assetKey, file.stream(), {
		httpMetadata: { contentType: type },
	});
	return updateMaterial(db, materialId, {
		...existing,
		imageAssetKey: assetKey,
	});
}
