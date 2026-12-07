import { eq, sql } from "drizzle-orm";
import type { MaterialType } from "../../shared/catalog";
import {
	ALL_PRODUCT_TYPES,
	buildCodeFallbackProductTypesPayload,
	buildProductTypesApiPayloadFromSpecs,
	type ProductTypeEditableBody,
	type ProductTypeSpec,
	editableBodyFromSpec,
	getCodeProductTypeSpec,
	isAllowedProductTypeId,
	listCodeProductTypeSpecs,
	mergeParamsWithCodeDefaults,
	productTypeSpecFromEditable,
} from "../../shared/product-types";
import { createDb, schema } from "../db";

type Db = ReturnType<typeof createDb>;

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
	for (const materialType of ALL_PRODUCT_TYPES) {
		const existing = await db
			.select()
			.from(schema.productTypeDefinitions)
			.where(eq(schema.productTypeDefinitions.materialType, materialType))
			.get();
		if (existing) continue;
		const code = getCodeProductTypeSpec(materialType);
		await db.insert(schema.productTypeDefinitions).values({
			materialType,
			definitionJson: JSON.stringify(editableBodyFromSpec(code)),
		});
	}
}

/**
 * Ensures table + seed rows. Returns false when storage is unavailable (callers use code defaults).
 */
export async function ensureProductTypeDefinitions(db: Db): Promise<boolean> {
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
	if (!row) return getCodeProductTypeSpec(materialType);
	const code = getCodeProductTypeSpec(materialType);
	const body = parseJson<ProductTypeEditableBody>(
		row.definitionJson,
		editableBodyFromSpec(code),
	);
	const merged = {
		...body,
		params: mergeParamsWithCodeDefaults(body.params, code.params),
	};
	return productTypeSpecFromEditable(materialType, merged);
}

export async function getResolvedProductTypeSpec(
	db: Db,
	materialType: MaterialType,
): Promise<ProductTypeSpec> {
	const storageOk = await ensureProductTypeDefinitions(db);
	if (!storageOk) return getCodeProductTypeSpec(materialType);
	return readProductTypeSpecFromDb(db, materialType);
}

export async function listResolvedProductTypeSpecs(
	db: Db,
): Promise<ProductTypeSpec[]> {
	const storageOk = await ensureProductTypeDefinitions(db);
	if (!storageOk) return listCodeProductTypeSpecs();
	return Promise.all(
		ALL_PRODUCT_TYPES.map((materialType) =>
			readProductTypeSpecFromDb(db, materialType),
		),
	);
}

export async function buildProductTypesApiPayload(db: Db) {
	try {
		const storageOk = await ensureProductTypeDefinitions(db);
		if (!storageOk) return buildCodeFallbackProductTypesPayload();
		const specs = await Promise.all(
			ALL_PRODUCT_TYPES.map((materialType) =>
				readProductTypeSpecFromDb(db, materialType),
			),
		);
		return buildProductTypesApiPayloadFromSpecs(specs, "database");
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
	};
	await db
		.update(schema.productTypeDefinitions)
		.set({
			definitionJson: JSON.stringify(normalized),
			updatedAt: new Date(),
		})
		.where(eq(schema.productTypeDefinitions.materialType, materialType));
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