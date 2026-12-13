import { eq, sql } from "drizzle-orm";
import type { MaterialType } from "../../shared/catalog";
import {
	isAllowedPresetImageValue,
	prunePresetParamImages,
	removePresetParamImage,
	upsertPresetParamImage,
} from "../../shared/preset-param-images";
import {
	ALL_PRODUCT_TYPES,
	buildCodeFallbackProductTypesPayload,
	buildProductTypesApiPayloadFromSpecs,
	type PresetParamImage,
	type ProductTypeEditableBody,
	type ProductTypeSpec,
	type ProductTypesApiPayload,
	editableBodyFromSpec,
	getCodeProductTypeSpec,
	isAllowedProductTypeId,
	listCodeProductTypeSpecs,
	mergeParamsWithCodeDefaults,
	productTypeSpecFromEditable,
} from "../../shared/product-types";
import { sewingShapeFor } from "../../shared/sewing-spec";
import { createDb, schema } from "../db";

type Db = ReturnType<typeof createDb>;

/** Isolate-local read caches for /api/product-types (invalidate on admin writes). */
let productTypesPayloadCache: ProductTypesApiPayload | null = null;
let productTypeSpecCache: Map<MaterialType, ProductTypeSpec> | null = null;

export function invalidateProductTypesCache(): void {
	productTypesPayloadCache = null;
	productTypeSpecCache = null;
}

/** Thrown when D1 cannot host product_type_definitions (even after idempotent DDL). */
export class ProductTypeDefinitionsStorageError extends Error {
	constructor() {
		super("product_type_definitions_unavailable");
		this.name = "ProductTypeDefinitionsStorageError";
	}
}

function isMissingProductTypeDefinitionsTable(err: unknown): boolean {
	const msg = String(err instanceof Error ? err.message : err);
	return /no such table:\s*product_type_definitions/i.test(msg);
}

/** Matches migration `0004_open_sentinels.sql` for production D1 that skipped wrangler migrate. */
export async function ensureProductTypeDefinitionsTable(db: Db): Promise<void> {
	await db.run(sql`
		CREATE TABLE IF NOT EXISTS product_type_definitions (
			material_type text PRIMARY KEY NOT NULL,
			definition_json text DEFAULT '{}' NOT NULL,
			updated_at integer DEFAULT (unixepoch() * 1000) NOT NULL
		)
	`);
}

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

async function seedProductTypeDefinitionRows(db: Db): Promise<void> {
	const existingRows = await db.select().from(schema.productTypeDefinitions);
	const have = new Set(existingRows.map((row) => row.materialType));
	for (const materialType of ALL_PRODUCT_TYPES) {
		if (have.has(materialType)) continue;
		const code = getCodeProductTypeSpec(materialType);
		await db.insert(schema.productTypeDefinitions).values({
			materialType,
			definitionJson: JSON.stringify(editableBodyFromSpec(code)),
		});
	}
}

/** Isolate-local: hot paths must not re-run DDL + per-type SELECTs every request. */
let productTypeDefinitionsReady: Promise<boolean> | null = null;

/**
 * Ensures table + seed rows. Returns false when storage is unavailable (callers use code defaults).
 */
export async function ensureProductTypeDefinitions(db: Db): Promise<boolean> {
	if (productTypeDefinitionsReady) return productTypeDefinitionsReady;
	productTypeDefinitionsReady = (async () => {
		const run = async () => {
			await ensureProductTypeDefinitionsTable(db);
			await seedProductTypeDefinitionRows(db);
		};
		try {
			await run();
			return true;
		} catch (err) {
			if (!isMissingProductTypeDefinitionsTable(err)) throw err;
			try {
				await run();
				return true;
			} catch (retryErr) {
				if (isMissingProductTypeDefinitionsTable(retryErr)) return false;
				throw retryErr;
			}
		}
	})().catch((err) => {
		productTypeDefinitionsReady = null;
		throw err;
	});
	return productTypeDefinitionsReady;
}

function specFromDefinitionRow(
	materialType: MaterialType,
	row: typeof schema.productTypeDefinitions.$inferSelect | undefined,
): ProductTypeSpec {
	const code = getCodeProductTypeSpec(materialType);
	if (!row) return code;
	const body = parseJson<ProductTypeEditableBody>(
		row.definitionJson,
		editableBodyFromSpec(code),
	);
	const merged = {
		...body,
		params: mergeParamsWithCodeDefaults(body.params, code.params),
		sewingShape: body.sewingShape ?? code.sewingShape ?? sewingShapeFor(materialType),
	};
	return productTypeSpecFromEditable(materialType, merged);
}

async function readProductTypeSpecFromDb(
	db: Db,
	materialType: MaterialType,
): Promise<ProductTypeSpec> {
	const row = await db
		.select()
		.from(schema.productTypeDefinitions)
		.where(eq(schema.productTypeDefinitions.materialType, materialType))
		.get();
	return specFromDefinitionRow(materialType, row);
}

async function loadAllProductTypeSpecs(
	db: Db,
): Promise<Map<MaterialType, ProductTypeSpec>> {
	if (productTypeSpecCache) return productTypeSpecCache;
	const rows = await db.select().from(schema.productTypeDefinitions);
	const byType = new Map(
		rows.map((row) => [row.materialType as MaterialType, row]),
	);
	const map = new Map<MaterialType, ProductTypeSpec>();
	for (const materialType of ALL_PRODUCT_TYPES) {
		map.set(
			materialType,
			specFromDefinitionRow(materialType, byType.get(materialType)),
		);
	}
	productTypeSpecCache = map;
	return map;
}

export async function getResolvedProductTypeSpec(
	db: Db,
	materialType: MaterialType,
): Promise<ProductTypeSpec> {
	const storageOk = await ensureProductTypeDefinitions(db);
	if (!storageOk) return getCodeProductTypeSpec(materialType);
	const cached = productTypeSpecCache?.get(materialType);
	if (cached) return cached;
	const map = await loadAllProductTypeSpecs(db);
	return map.get(materialType) ?? getCodeProductTypeSpec(materialType);
}

export async function listResolvedProductTypeSpecs(
	db: Db,
): Promise<ProductTypeSpec[]> {
	const storageOk = await ensureProductTypeDefinitions(db);
	if (!storageOk) return listCodeProductTypeSpecs();
	const map = await loadAllProductTypeSpecs(db);
	return ALL_PRODUCT_TYPES.map(
		(materialType) =>
			map.get(materialType) ?? getCodeProductTypeSpec(materialType),
	);
}

export async function buildProductTypesApiPayload(db: Db) {
	if (productTypesPayloadCache) return productTypesPayloadCache;
	try {
		const storageOk = await ensureProductTypeDefinitions(db);
		if (!storageOk) return buildCodeFallbackProductTypesPayload();
		const map = await loadAllProductTypeSpecs(db);
		const specs = ALL_PRODUCT_TYPES.map(
			(materialType) =>
				map.get(materialType) ?? getCodeProductTypeSpec(materialType),
		);
		const payload = buildProductTypesApiPayloadFromSpecs(specs, "database");
		productTypesPayloadCache = payload;
		return payload;
	} catch (err) {
		if (isMissingProductTypeDefinitionsTable(err)) {
			return buildCodeFallbackProductTypesPayload();
		}
		throw err;
	}
}

export async function updateProductTypeDefinition(
	db: Db,
	materialType: MaterialType,
	body: ProductTypeEditableBody,
): Promise<ProductTypeSpec> {
	const storageOk = await ensureProductTypeDefinitions(db);
	if (!storageOk) throw new ProductTypeDefinitionsStorageError();
	const code = getCodeProductTypeSpec(materialType);
	const normalized: ProductTypeEditableBody = {
		label: body.label?.trim() || code.label,
		summary: body.summary?.trim() || code.summary,
		params: Array.isArray(body.params)
			? mergeParamsWithCodeDefaults(body.params, code.params)
			: code.params,
		dimensionBounds: body.dimensionBounds ?? code.dimensionBounds,
		materialPresets: Array.isArray(body.materialPresets)
			? body.materialPresets.filter(Boolean)
			: code.materialPresets,
		sewingShape: body.sewingShape ?? code.sewingShape ?? sewingShapeFor(materialType),
		presetParamImages: Array.isArray(body.presetParamImages)
			? body.presetParamImages
			: undefined,
	};
	const interim = productTypeSpecFromEditable(materialType, normalized);
	const presetParamImages = prunePresetParamImages(
		interim,
		normalized.presetParamImages,
	);
	normalized.presetParamImages =
		presetParamImages.length > 0 ? presetParamImages : undefined;
	await db
		.update(schema.productTypeDefinitions)
		.set({
			definitionJson: JSON.stringify(normalized),
			updatedAt: new Date(),
		})
		.where(eq(schema.productTypeDefinitions.materialType, materialType));
	invalidateProductTypesCache();
	return productTypeSpecFromEditable(materialType, normalized);
}

export function validateProductTypePatch(
	materialType: string,
	body: unknown,
): { ok: true; materialType: MaterialType; body: ProductTypeEditableBody } | {
	ok: false;
	error: string;
} {
	if (!isAllowedProductTypeId(materialType)) {
		return { ok: false, error: "product_type_not_allowed" };
	}
	if (!body || typeof body !== "object") {
		return { ok: false, error: "invalid_body" };
	}
	const b = body as ProductTypeEditableBody;
	if (typeof b.label !== "string" || typeof b.summary !== "string") {
		return { ok: false, error: "label_summary_required" };
	}
	return { ok: true, materialType, body: b };
}

export async function resetProductTypeToCode(
	db: Db,
	materialType: MaterialType,
): Promise<ProductTypeSpec> {
	const code = getCodeProductTypeSpec(materialType);
	return updateProductTypeDefinition(
		db,
		materialType,
		editableBodyFromSpec(code),
	);
}

export function productTypeUpdatedAt(db: Db, materialType: MaterialType) {
	return db
		.select()
		.from(schema.productTypeDefinitions)
		.where(eq(schema.productTypeDefinitions.materialType, materialType))
		.get()
		.then((row) => (row ? msToIso(row.updatedAt) : null));
}

async function readEditableBody(
	db: Db,
	materialType: MaterialType,
): Promise<ProductTypeEditableBody> {
	const spec = await readProductTypeSpecFromDb(db, materialType);
	return editableBodyFromSpec(spec);
}

function sanitizePresetFileName(name: string): string {
	return name.replace(/[^\w.\-()+\u4e00-\u9fff]/g, "_").slice(0, 120);
}

export async function uploadProductTypePresetParamImage(
	db: Db,
	env: Env,
	materialType: MaterialType,
	paramKey: string,
	value: string,
	file: File,
): Promise<ProductTypeSpec> {
	const storageOk = await ensureProductTypeDefinitions(db);
	if (!storageOk) throw new ProductTypeDefinitionsStorageError();
	const spec = await readProductTypeSpecFromDb(db, materialType);
	const paramDef = spec.params.find((p) => p.key === paramKey);
	if (!paramDef || paramDef.imageRule === "none") {
		throw new Error("param_image_not_allowed");
	}
	const trimmedValue = value.trim();
	if (!isAllowedPresetImageValue(spec, paramKey, trimmedValue)) {
		throw new Error("preset_value_not_allowed");
	}
	if (!env.FILES) throw new Error("files_binding_missing");

	const safeName = sanitizePresetFileName(file.name || "preset.png");
	const assetKey = `product-types/${materialType}/preset-images/${paramKey}/${encodeURIComponent(trimmedValue)}/${crypto.randomUUID()}-${safeName}`;
	await env.FILES.put(assetKey, file.stream(), {
		httpMetadata: { contentType: file.type },
	});

	const body = await readEditableBody(db, materialType);
	const asset: PresetParamImage = {
		paramKey,
		value: trimmedValue,
		fileName: safeName,
		mimeType: file.type,
		assetKey,
		uploadedAt: new Date().toISOString(),
	};
	body.presetParamImages = upsertPresetParamImage(body.presetParamImages, asset);
	return updateProductTypeDefinition(db, materialType, body);
}

export async function deleteProductTypePresetParamImage(
	db: Db,
	materialType: MaterialType,
	paramKey: string,
	value: string,
): Promise<ProductTypeSpec> {
	const body = await readEditableBody(db, materialType);
	body.presetParamImages = removePresetParamImage(
		body.presetParamImages,
		paramKey,
		value.trim(),
	);
	if (body.presetParamImages?.length === 0) {
		body.presetParamImages = undefined;
	}
	return updateProductTypeDefinition(db, materialType, body);
}