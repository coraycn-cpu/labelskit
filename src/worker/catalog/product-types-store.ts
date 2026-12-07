import { eq } from "drizzle-orm";
import type { MaterialType } from "../../shared/catalog";
import {
	ALL_PRODUCT_TYPES,
	buildProductTypesApiPayloadFromSpecs,
	type ProductTypeEditableBody,
	type ProductTypeSpec,
	editableBodyFromSpec,
	getCodeProductTypeSpec,
	isAllowedProductTypeId,
	productTypeSpecFromEditable,
} from "../../shared/product-types";
import { createDb, schema } from "../db";

type Db = ReturnType<typeof createDb>;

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

export async function ensureProductTypeDefinitions(db: Db): Promise<void> {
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

export async function getResolvedProductTypeSpec(
	db: Db,
	materialType: MaterialType,
): Promise<ProductTypeSpec> {
	await ensureProductTypeDefinitions(db);
	const row = await db
		.select()
		.from(schema.productTypeDefinitions)
		.where(eq(schema.productTypeDefinitions.materialType, materialType))
		.get();
	if (!row) return getCodeProductTypeSpec(materialType);
	const body = parseJson<ProductTypeEditableBody>(
		row.definitionJson,
		editableBodyFromSpec(getCodeProductTypeSpec(materialType)),
	);
	return productTypeSpecFromEditable(materialType, body);
}

export async function listResolvedProductTypeSpecs(
	db: Db,
): Promise<ProductTypeSpec[]> {
	await ensureProductTypeDefinitions(db);
	const specs: ProductTypeSpec[] = [];
	for (const materialType of ALL_PRODUCT_TYPES) {
		specs.push(await getResolvedProductTypeSpec(db, materialType));
	}
	return specs;
}

export async function buildProductTypesApiPayload(db: Db) {
	const specs = await listResolvedProductTypeSpecs(db);
	return buildProductTypesApiPayloadFromSpecs(specs, "database");
}

export async function updateProductTypeDefinition(
	db: Db,
	materialType: MaterialType,
	body: ProductTypeEditableBody,
): Promise<ProductTypeSpec> {
	await ensureProductTypeDefinitions(db);
	const code = getCodeProductTypeSpec(materialType);
	const normalized: ProductTypeEditableBody = {
		label: body.label?.trim() || code.label,
		summary: body.summary?.trim() || code.summary,
		params: Array.isArray(body.params) ? body.params : code.params,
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