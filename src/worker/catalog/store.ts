import { and, desc, eq, or, sql } from "drizzle-orm";
import type {
	GarmentType,
	MaterialType,
	StyleCard,
	StylePreview,
	StyleTag,
	SuiteCard,
} from "../../shared/catalog";
import type { StyleDetailPayload } from "../../shared/design";
import { buildStyleDetail } from "./detail";
import type {
	ParameterPresetRecord,
	ParameterSchemaRecord,
	ProductTemplateRecord,
	StyleSuiteRecord,
	TemplateRelationRecord,
	TemplateVersionRecord,
} from "../../shared/template-admin";
import type { Db } from "../db";
import { schema } from "../db";
import { DEFAULT_PARAMETER_SCHEMAS } from "./parameter-schemas";
import {
	schemaRecordForProductSpec,
} from "../../shared/parameter-schemas";
import { ALL_PRODUCT_TYPES } from "../../shared/product-types";
import {
	ensureProductTypeDefinitions,
	getResolvedProductTypeSpec,
} from "./product-types-store";
import { styleSeed, suiteSeed } from "./seed";

function newId(prefix: string): string {
	return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function parseJson<T>(raw: string, fallback: T): T {
	try {
		return JSON.parse(raw) as T;
	} catch {
		return fallback;
	}
}

function msToIso(ms: number | Date | null | undefined): string {
	if (ms == null) return "";
	const n = typeof ms === "number" ? ms : ms.getTime();
	return new Date(n).toISOString();
}

export function rowToStyleCard(row: typeof schema.productTemplates.$inferSelect): StyleCard {
	return {
		id: row.id,
		slug: row.slug,
		name: row.name,
		materialType: row.materialType as MaterialType,
		styleTags: parseJson<StyleTag[]>(row.styleTagsJson, []),
		garmentTypes: parseJson<GarmentType[]>(row.garmentTypesJson, []),
		preview: parseJson<StylePreview>(row.previewJson, {
			brandMark: row.name,
			tone: "paper",
		}),
		defaultMaterial: row.defaultMaterial,
		defaultSize: row.defaultSize,
		defaultFold: row.defaultFold,
		defaultSewPlacement: row.defaultSewPlacement,
		moq: row.moq,
		referencePriceCents: row.referencePriceCents,
		supportsSuite: row.supportsSuite,
		suiteMaterials: parseJson<MaterialType[]>(row.suiteMaterialsJson, []),
		isPlaceholder: row.isPlaceholder || undefined,
		status: row.status === "published" ? "published" : "draft",
	};
}

export function rowToSuiteCard(row: typeof schema.styleSuites.$inferSelect): SuiteCard {
	return {
		id: row.id,
		slug: row.slug,
		name: row.name,
		styleTags: parseJson<StyleTag[]>(row.styleTagsJson, []),
		garmentTypes: parseJson<GarmentType[]>(row.garmentTypesJson, []),
		preview: parseJson<StylePreview>(row.previewJson, {
			brandMark: row.name,
			tone: "paper",
		}),
		materials: parseJson<MaterialType[]>(row.materialsJson, []),
		moq: row.moq,
		referencePriceLabel: row.referencePriceLabel,
		referencePriceCents: row.referencePriceCents,
		status: row.status === "published" ? "published" : "draft",
	};
}

function rowToProductTemplate(
	row: typeof schema.productTemplates.$inferSelect,
): ProductTemplateRecord {
	return {
		id: row.id,
		slug: row.slug,
		name: row.name,
		materialType: row.materialType as MaterialType,
		styleTags: parseJson(row.styleTagsJson, []),
		garmentTypes: parseJson(row.garmentTypesJson, []),
		preview: parseJson(row.previewJson, { brandMark: row.name, tone: "paper" }),
		defaultMaterial: row.defaultMaterial,
		defaultSize: row.defaultSize,
		defaultFold: row.defaultFold,
		defaultSewPlacement: row.defaultSewPlacement,
		moq: row.moq,
		referencePriceCents: row.referencePriceCents,
		supportsSuite: row.supportsSuite,
		suiteMaterials: parseJson(row.suiteMaterialsJson, []),
		isPlaceholder: row.isPlaceholder || undefined,
		status: row.status as ProductTemplateRecord["status"],
		activeVersionId: row.activeVersionId,
		activeVersion: row.activeVersion,
		createdAt: msToIso(row.createdAt),
		updatedAt: msToIso(row.updatedAt),
	};
}

export async function ensureParameterSchemas(db: Db): Promise<void> {
	for (const def of Object.values(DEFAULT_PARAMETER_SCHEMAS)) {
		const existing = await db
			.select()
			.from(schema.parameterSchemas)
			.where(eq(schema.parameterSchemas.materialType, def.materialType))
			.get();
		if (existing) continue;
		await db.insert(schema.parameterSchemas).values({
			id: def.id,
			materialType: def.materialType,
			label: def.label,
			fieldsJson: JSON.stringify(def.fields),
		});
	}
}

async function seedCatalogFromMock(db: Db): Promise<void> {
	const count = await db
		.select({ n: sql<number>`count(*)` })
		.from(schema.productTemplates)
		.get();
	if ((count?.n ?? 0) > 0) return;

	const now = Date.now();

	for (const style of styleSeed) {
		const versionId = newId("tv");
		await db.insert(schema.productTemplates).values({
			id: style.id,
			slug: style.slug,
			name: style.name,
			materialType: style.materialType,
			styleTagsJson: JSON.stringify(style.styleTags),
			garmentTypesJson: JSON.stringify(style.garmentTypes),
			previewJson: JSON.stringify(style.preview),
			defaultMaterial: style.defaultMaterial,
			defaultSize: style.defaultSize,
			defaultFold: style.defaultFold,
			defaultSewPlacement: style.defaultSewPlacement,
			moq: style.moq,
			referencePriceCents: style.referencePriceCents,
			supportsSuite: style.supportsSuite,
			suiteMaterialsJson: JSON.stringify(style.suiteMaterials ?? []),
			isPlaceholder: Boolean(style.isPlaceholder),
			status: style.status === "published" ? "published" : "draft",
			activeVersionId: versionId,
			activeVersion: 1,
			createdAt: new Date(now),
			updatedAt: new Date(now),
		});

		await db.insert(schema.templateVersions).values({
			id: versionId,
			templateId: style.id,
			version: 1,
			status: style.status === "published" ? "published" : "draft",
			changelog: "Phase 7 bootstrap from mock seed",
			publishedAt:
				style.status === "published" ? new Date(now) : undefined,
		});

		await db.insert(schema.parameterPresets).values({
			id: newId("pp"),
			templateId: style.id,
			versionId,
			name: "默认方案",
			kind: "default",
			isDefault: true,
			itemParamsJson: JSON.stringify({
				material: style.defaultMaterial,
				foldMethod: style.defaultFold,
				sewPlacement: style.defaultSewPlacement,
			}),
			displaySize: style.defaultSize,
			displayMaterial: style.defaultMaterial,
			sortOrder: 0,
		});

		/** Also mirror legacy templates table for project FK compatibility */
		const legacy = await db
			.select()
			.from(schema.templates)
			.where(eq(schema.templates.id, style.id))
			.get();
		if (!legacy) {
			await db.insert(schema.templates).values({
				id: style.id,
				slug: style.slug,
				name: style.name,
				materialType: style.materialType,
				status: style.status,
				defaultParamsJson: "{}",
			});
		}
	}

	for (const style of styleSeed) {
		const types = style.suiteMaterials ?? [];
		let order = 0;
		for (const mt of types) {
			if (mt === style.materialType) continue;
			const companion = styleSeed.find(
				(s) =>
					s.status === "published" &&
					s.materialType === mt &&
					s.styleTags.some((t) => style.styleTags.includes(t)),
			) ?? styleSeed.find((s) => s.materialType === mt);
			if (!companion) continue;
			await db.insert(schema.templateRelations).values({
				id: newId("tr"),
				templateId: style.id,
				relatedTemplateId: companion.id,
				materialType: mt,
				sortOrder: order++,
				reason:
					mt === "hangtag"
						? "吊牌占位，可与当前系列同步品牌信息"
						: "同系列默认搭配，品牌视觉一致",
			});
		}
	}

	for (const suite of suiteSeed) {
		const members = suite.materials
			.map((mt) => styleSeed.find((s) => s.materialType === mt && s.status === "published"))
			.filter((x): x is (typeof styleSeed)[number] => Boolean(x));
		await db.insert(schema.styleSuites).values({
			id: suite.id,
			slug: suite.slug,
			name: suite.name,
			styleTagsJson: JSON.stringify(suite.styleTags),
			garmentTypesJson: JSON.stringify(suite.garmentTypes),
			previewJson: JSON.stringify(suite.preview),
			materialsJson: JSON.stringify(suite.materials),
			memberTemplateIdsJson: JSON.stringify(members.map((m) => m.id)),
			moq: suite.moq,
			referencePriceLabel: suite.referencePriceLabel,
			referencePriceCents: suite.referencePriceCents,
			status: suite.status === "published" ? "published" : "draft",
			createdAt: new Date(now),
			updatedAt: new Date(now),
		});
	}
}

export async function ensureCatalogReady(db: Db): Promise<void> {
	await ensureParameterSchemas(db);
	await ensureProductTypeDefinitions(db);
	await seedCatalogFromMock(db);
}

export async function listPublishedStyles(db: Db): Promise<StyleCard[]> {
	await ensureCatalogReady(db);
	const rows = await db
		.select()
		.from(schema.productTemplates)
		.where(eq(schema.productTemplates.status, "published"));
	return rows.map(rowToStyleCard);
}

export async function listPublishedSuites(db: Db): Promise<SuiteCard[]> {
	await ensureCatalogReady(db);
	const rows = await db
		.select()
		.from(schema.styleSuites)
		.where(eq(schema.styleSuites.status, "published"));
	return rows.map(rowToSuiteCard);
}

export async function getStyleByIdOrSlug(
	db: Db,
	idOrSlug: string,
): Promise<StyleCard | undefined> {
	await ensureCatalogReady(db);
	const row = await db
		.select()
		.from(schema.productTemplates)
		.where(
			or(
				eq(schema.productTemplates.id, idOrSlug),
				eq(schema.productTemplates.slug, idOrSlug),
			),
		)
		.get();
	if (!row || row.status !== "published") return undefined;
	return rowToStyleCard(row);
}

export async function getSuiteMemberStyles(
	db: Db,
	suiteIdOrSlug: string,
): Promise<StyleCard[]> {
	await ensureCatalogReady(db);
	const row = await db
		.select()
		.from(schema.styleSuites)
		.where(
			or(
				eq(schema.styleSuites.id, suiteIdOrSlug),
				eq(schema.styleSuites.slug, suiteIdOrSlug),
			),
		)
		.get();
	if (!row || row.status !== "published") return [];

	const suite = rowToSuiteCard(row);
	const memberIds = parseJson<string[]>(row.memberTemplateIdsJson, []);
	const byId = new Map<string, StyleCard>();
	for (const id of memberIds) {
		const style = await getStyleByIdOrSlug(db, id);
		if (style) byId.set(style.id, style);
	}
	const byType = new Map<MaterialType, StyleCard>();
	for (const style of byId.values()) {
		byType.set(style.materialType, style);
	}
	return suite.materials
		.map((mt) => byType.get(mt))
		.filter((x): x is StyleCard => Boolean(x));
}

export async function getSuiteByIdOrSlug(
	db: Db,
	idOrSlug: string,
): Promise<SuiteCard | undefined> {
	await ensureCatalogReady(db);
	const row = await db
		.select()
		.from(schema.styleSuites)
		.where(
			or(
				eq(schema.styleSuites.id, idOrSlug),
				eq(schema.styleSuites.slug, idOrSlug),
			),
		)
		.get();
	if (!row || row.status !== "published") return undefined;
	return rowToSuiteCard(row);
}

export async function getAdminTemplate(
	db: Db,
	templateId: string,
): Promise<ProductTemplateRecord | undefined> {
	const row = await db
		.select()
		.from(schema.productTemplates)
		.where(eq(schema.productTemplates.id, templateId))
		.get();
	return row ? rowToProductTemplate(row) : undefined;
}

export async function listAdminTemplates(db: Db): Promise<ProductTemplateRecord[]> {
	await ensureCatalogReady(db);
	const rows = await db
		.select()
		.from(schema.productTemplates)
		.orderBy(desc(schema.productTemplates.updatedAt));
	return rows.map(rowToProductTemplate);
}

export async function listAdminSuites(db: Db): Promise<StyleSuiteRecord[]> {
	await ensureCatalogReady(db);
	const rows = await db.select().from(schema.styleSuites);
	return rows.map((row) => ({
		id: row.id,
		slug: row.slug,
		name: row.name,
		styleTags: parseJson(row.styleTagsJson, []),
		garmentTypes: parseJson(row.garmentTypesJson, []),
		preview: parseJson(row.previewJson, { brandMark: row.name, tone: "paper" }),
		materials: parseJson(row.materialsJson, []),
		memberTemplateIds: parseJson(row.memberTemplateIdsJson, []),
		moq: row.moq,
		referencePriceLabel: row.referencePriceLabel,
		referencePriceCents: row.referencePriceCents,
		status: row.status as StyleSuiteRecord["status"],
		createdAt: msToIso(row.createdAt),
		updatedAt: msToIso(row.updatedAt),
	}));
}

export async function getParameterSchema(
	db: Db,
	materialType: MaterialType,
): Promise<ParameterSchemaRecord | null> {
	await ensureParameterSchemas(db);
	await ensureProductTypeDefinitions(db);
	const spec = await getResolvedProductTypeSpec(db, materialType);
	const row = await db
		.select()
		.from(schema.productTypeDefinitions)
		.where(eq(schema.productTypeDefinitions.materialType, materialType))
		.get();
	const updatedAt = row?.updatedAt
		? new Date(row.updatedAt).toISOString()
		: "database";
	return schemaRecordForProductSpec(spec, updatedAt);
}

export async function listAllParameterSchemas(
	db: Db,
): Promise<ParameterSchemaRecord[]> {
	const out: ParameterSchemaRecord[] = [];
	for (const materialType of ALL_PRODUCT_TYPES) {
		const s = await getParameterSchema(db, materialType);
		if (s) out.push(s);
	}
	return out;
}

export async function listPresetsForTemplate(
	db: Db,
	templateId: string,
	versionId?: string,
): Promise<ParameterPresetRecord[]> {
	const vid =
		versionId ??
		(
			await db
				.select()
				.from(schema.productTemplates)
				.where(eq(schema.productTemplates.id, templateId))
				.get()
		)?.activeVersionId;
	if (!vid) return [];
	const rows = await db
		.select()
		.from(schema.parameterPresets)
		.where(
			and(
				eq(schema.parameterPresets.templateId, templateId),
				eq(schema.parameterPresets.versionId, vid),
			),
		);
	return rows.map((row) => ({
		id: row.id,
		templateId: row.templateId,
		versionId: row.versionId,
		name: row.name,
		kind: row.kind as ParameterPresetRecord["kind"],
		isDefault: row.isDefault,
		itemParams: parseJson(row.itemParamsJson, {}),
		displaySize: row.displaySize ?? undefined,
		displayMaterial: row.displayMaterial ?? undefined,
		sortOrder: row.sortOrder,
	}));
}

export async function listRelationsForTemplate(
	db: Db,
	templateId: string,
): Promise<TemplateRelationRecord[]> {
	const rows = await db
		.select()
		.from(schema.templateRelations)
		.where(eq(schema.templateRelations.templateId, templateId));
	return rows
		.map((row) => ({
			id: row.id,
			templateId: row.templateId,
			relatedTemplateId: row.relatedTemplateId,
			materialType: row.materialType as MaterialType,
			sortOrder: row.sortOrder,
			reason: row.reason,
		}))
		.sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function getActiveVersion(
	db: Db,
	templateId: string,
): Promise<TemplateVersionRecord | undefined> {
	const tpl = await db
		.select()
		.from(schema.productTemplates)
		.where(eq(schema.productTemplates.id, templateId))
		.get();
	if (!tpl?.activeVersionId) return undefined;
	const ver = await db
		.select()
		.from(schema.templateVersions)
		.where(eq(schema.templateVersions.id, tpl.activeVersionId))
		.get();
	if (!ver) return undefined;
	return {
		id: ver.id,
		templateId: ver.templateId,
		version: ver.version,
		status: ver.status as TemplateVersionRecord["status"],
		changelog: ver.changelog,
		publishedAt: ver.publishedAt ? msToIso(ver.publishedAt) : null,
		createdAt: msToIso(ver.createdAt),
	};
}

export async function buildPublishedStyleDetail(
	db: Db,
	style: StyleCard,
): Promise<StyleDetailPayload> {
	const tplRow = await db
		.select()
		.from(schema.productTemplates)
		.where(eq(schema.productTemplates.id, style.id))
		.get();

	const [presets, relations, parameterSchema, productTypeSpec] =
		await Promise.all([
			listPresetsForTemplate(db, style.id, tplRow?.activeVersionId ?? undefined),
			listRelationsForTemplate(db, style.id),
			getParameterSchema(db, style.materialType),
			getResolvedProductTypeSpec(db, style.materialType),
		]);

	const relatedStylesById: Record<string, StyleCard> = {};
	for (const rel of relations) {
		const row = await db
			.select()
			.from(schema.productTemplates)
			.where(eq(schema.productTemplates.id, rel.relatedTemplateId))
			.get();
		if (row && row.status === "published") {
			relatedStylesById[row.id] = rowToStyleCard(row);
		}
	}

	return buildStyleDetail(style, {
		templateVersion: tplRow?.activeVersion,
		presets,
		parameterSchema,
		productTypeSpec,
		relations,
		relatedStylesById,
	});
}

export async function findCompanionStyleForProject(
	db: Db,
	sourceStyleId: string,
	materialType: MaterialType,
): Promise<StyleCard | undefined> {
	const relations = await listRelationsForTemplate(db, sourceStyleId);
	const hit = relations.find((r) => r.materialType === materialType);
	if (hit) {
		const rel = await db
			.select()
			.from(schema.productTemplates)
			.where(eq(schema.productTemplates.id, hit.relatedTemplateId))
			.get();
		if (rel && rel.status === "published") return rowToStyleCard(rel);
	}
	const fallback = await db
		.select()
		.from(schema.productTemplates)
		.where(
			and(
				eq(schema.productTemplates.materialType, materialType),
				eq(schema.productTemplates.status, "published"),
			),
		)
		.limit(1)
		.get();
	return fallback ? rowToStyleCard(fallback) : undefined;
}

export { newId, rowToProductTemplate, parseJson, msToIso };