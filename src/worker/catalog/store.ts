import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { resolveBlankLabelFacePreview } from "../../shared/blank-label-face-preview";
import {
	migrateLegacyMaterialType,
	type GarmentType,
	type MaterialType,
	type StyleCard,
	type StylePreview,
	type StyleTag,
	type SuiteCard,
} from "../../shared/catalog";
import type { SampleReference } from "../../shared/sample-analysis";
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
import {
	defaultTemplateSewingSpec,
	normalizeTemplateSewingSpec,
	resolveWovenTaxonomyFromSpec,
	type TemplateSewingSpecValues,
} from "../../shared/sewing-spec";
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
import {
	ensureStandardWovenMaterials,
	seedMaterialsIfEmpty,
} from "./materials-store";
import { seedRetailGoodsIfEmpty } from "./retail-goods-store";
import {
	physicalCaseAssetKeyFromSpec,
	BLANK_LABEL_PHYSICAL_CASE_SLOT,
	PRIVATE_SAMPLE_SCOPE,
	publishSampleAsset,
} from "../../shared/blank-label";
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

function parseSewingSpec(
	raw: string | null | undefined,
	materialType: MaterialType,
	row: {
		defaultSize: string;
		defaultSewPlacement: string;
	},
): TemplateSewingSpecValues {
	const parsed = parseJson<Partial<TemplateSewingSpecValues>>(raw ?? "{}", {});
	return normalizeTemplateSewingSpec(materialType, parsed, row);
}

export function sampleReferenceFromSewingSpec(
	sewing: TemplateSewingSpecValues,
): SampleReference | undefined {
	return sewing.sampleReference;
}

/** 建项时从库内 sewingSpec 读取样片核对（不通过公开 catalog 下发）。 */
export async function loadTemplateSampleReference(
	db: Db,
	templateId: string,
): Promise<SampleReference | undefined> {
	const row = await db
		.select({
			materialType: schema.productTemplates.materialType,
			sewingSpecJson: schema.productTemplates.sewingSpecJson,
			defaultSize: schema.productTemplates.defaultSize,
			defaultSewPlacement: schema.productTemplates.defaultSewPlacement,
		})
		.from(schema.productTemplates)
		.where(eq(schema.productTemplates.id, templateId))
		.get();
	if (!row) return undefined;
	const materialType = migrateLegacyMaterialType(row.materialType);
	const sewing = parseSewingSpec(row.sewingSpecJson, materialType, row);
	return sampleReferenceFromSewingSpec(sewing);
}

export function rowToStyleCard(row: typeof schema.productTemplates.$inferSelect): StyleCard {
	const materialType = migrateLegacyMaterialType(row.materialType);
	const sewing = parseSewingSpec(row.sewingSpecJson, materialType, row);
	const wovenTaxonomy = resolveWovenTaxonomyFromSpec(materialType, sewing);
	const preview = parseJson<StylePreview>(row.previewJson, {
		brandMark: row.name,
		tone: "paper",
	});
	return {
		id: row.id,
		slug: row.slug,
		name: row.name,
		materialType,
		wovenTaxonomy,
		materialId: row.materialId ?? null,
		styleTags: parseJson<StyleTag[]>(row.styleTagsJson, []),
		garmentTypes: parseJson<GarmentType[]>(row.garmentTypesJson, []),
		preview,
		facePreview: resolveBlankLabelFacePreview(
			materialType,
			preview.brandMark,
			sewing,
			preview,
		),
		defaultMaterial: row.defaultMaterial,
		defaultSize: row.defaultSize,
		defaultFold: row.defaultFold,
		defaultSewPlacement: row.defaultSewPlacement,
		moq: row.moq,
		referencePriceCents: row.referencePriceCents,
		supportsSuite: row.supportsSuite,
		suiteMaterials: parseJson<string[]>(row.suiteMaterialsJson, []).map(
			migrateLegacyMaterialType,
		),
		isPlaceholder: row.isPlaceholder || undefined,
		physicalCaseAssetKey: physicalCaseAssetKeyFromSpec(sewing),
		status: row.status === "published" ? "published" : "draft",
	};
}

export function rowToSuiteCard(row: typeof schema.styleSuites.$inferSelect): SuiteCard {
	const materials = parseJson<string[]>(row.materialsJson, []).map(
		migrateLegacyMaterialType,
	);
	const rawPreview = parseJson<StylePreview>(row.previewJson, {
		brandMark: row.name,
		tone: "paper",
	});
	const hasHangtag = materials.some((m) => String(m).includes("hangtag"));
	const sanitizedSubtitle =
		!hasHangtag && rawPreview.subtitle
			? rawPreview.subtitle
					.replace(/\s*[+＋·/]\s*吊牌/g, "")
					.replace(/吊牌\s*[+＋·/]\s*/g, "")
					.replace(/吊牌/g, "")
					.trim()
			: rawPreview.subtitle;
	return {
		id: row.id,
		slug: row.slug,
		name: row.name,
		styleTags: parseJson<StyleTag[]>(row.styleTagsJson, []),
		garmentTypes: parseJson<GarmentType[]>(row.garmentTypesJson, []),
		preview: {
			...rawPreview,
			...(sanitizedSubtitle !== undefined ? { subtitle: sanitizedSubtitle } : {}),
		},
		materials,
		moq: row.moq,
		referencePriceLabel: row.referencePriceLabel,
		referencePriceCents: row.referencePriceCents,
		status: row.status === "published" ? "published" : "draft",
	};
}

function rowToProductTemplate(
	row: typeof schema.productTemplates.$inferSelect,
): ProductTemplateRecord {
	const materialType = migrateLegacyMaterialType(row.materialType);
	return {
		id: row.id,
		slug: row.slug,
		name: row.name,
		materialType,
		materialId: row.materialId ?? null,
		styleTags: parseJson(row.styleTagsJson, []),
		garmentTypes: parseJson(row.garmentTypesJson, []),
		preview: parseJson(row.previewJson, { brandMark: row.name, tone: "paper" }),
		defaultMaterial: row.defaultMaterial,
		defaultSize: row.defaultSize,
		defaultFold: row.defaultFold,
		defaultSewPlacement: row.defaultSewPlacement,
		sewingSpec: parseSewingSpec(row.sewingSpecJson, materialType, row),
		moq: row.moq,
		referencePriceCents: row.referencePriceCents,
		supportsSuite: row.supportsSuite,
		suiteMaterials: parseJson<string[]>(row.suiteMaterialsJson, []).map(
			migrateLegacyMaterialType,
		),
		isPlaceholder: row.isPlaceholder || undefined,
		status: row.status as ProductTemplateRecord["status"],
		activeVersionId: row.activeVersionId,
		activeVersion: row.activeVersion,
		createdAt: msToIso(row.createdAt),
		updatedAt: msToIso(row.updatedAt),
	};
}

export async function ensureParameterSchemas(db: Db): Promise<void> {
	const existingRows = await db.select().from(schema.parameterSchemas);
	const have = new Set(existingRows.map((row) => row.materialType));
	for (const def of Object.values(DEFAULT_PARAMETER_SCHEMAS)) {
		if (have.has(def.materialType)) continue;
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
		const sewingSpec = defaultTemplateSewingSpec(style.materialType);
		await db.insert(schema.productTemplates).values({
			id: style.id,
			slug: style.slug,
			name: style.name,
			materialType: style.materialType,
			materialId: style.materialId ?? null,
			styleTagsJson: JSON.stringify(style.styleTags),
			garmentTypesJson: JSON.stringify(style.garmentTypes),
			previewJson: JSON.stringify(style.preview),
			defaultMaterial: style.defaultMaterial,
			defaultSize: style.defaultSize,
			defaultFold: style.defaultFold,
			defaultSewPlacement: style.defaultSewPlacement,
			sewingSpecJson: JSON.stringify({
				...sewingSpec,
				sewPlacement: style.defaultSewPlacement || sewingSpec.sewPlacement,
			}),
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
				reason: "同材料体系配套，品牌视觉一致",
			});
		}
	}

	for (const suite of suiteSeed) {
		const members = suite.materials
			.map((mt) => {
				const candidates = styleSeed.filter(
					(s) =>
						s.materialType === mt &&
						s.status === "published" &&
						!s.isPlaceholder,
				);
				return (
					candidates.find((s) =>
						s.styleTags.some((tag) => suite.styleTags.includes(tag)),
					) ?? candidates[0]
				);
			})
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

/** Isolate-local flags: avoid repeating DDL / no-op migrations on every request. */
let sewingColumnsReady = false;
let legacyMigrationCheckedClean = false;
let catalogReadyPromise: Promise<void> | null = null;

/** Isolate-local published catalog cards (invalidate on admin publish/edit). */
let publishedCatalogCache: {
	styles: StyleCard[];
	suites: SuiteCard[];
} | null = null;
let publishedCatalogLoad: Promise<{
	styles: StyleCard[];
	suites: SuiteCard[];
}> | null = null;

export function invalidatePublishedCatalogCache(): void {
	publishedCatalogCache = null;
	publishedCatalogLoad = null;
}

const LEGACY_PRODUCT_TYPE_PAIRS: Array<[string, string]> = [
	["main_label", "double_end_main_label"],
	["size_label", "single_end_size_label"],
	["care_label", "single_end_care_label"],
	["hangtag", "single_end_main_label"],
];

const LEGACY_PRODUCT_TYPE_IDS = LEGACY_PRODUCT_TYPE_PAIRS.map(([from]) => from);

/** Idempotent columns for staging/production that may lag behind wrangler migrate. */
export async function ensureProductTemplateSewingColumns(db: Db): Promise<void> {
	if (sewingColumnsReady) return;
	try {
		await db.run(
			sql`SELECT material_id, sewing_spec_json FROM product_templates LIMIT 1`,
		);
		sewingColumnsReady = true;
		return;
	} catch {
		/* columns missing — fall through to ALTER */
	}
	try {
		await db.run(
			sql`ALTER TABLE product_templates ADD COLUMN material_id text`,
		);
	} catch {
		/* column exists */
	}
	try {
		await db.run(
			sql`ALTER TABLE product_templates ADD COLUMN sewing_spec_json text DEFAULT '{}' NOT NULL`,
		);
	} catch {
		/* column exists */
	}
	sewingColumnsReady = true;
}

async function legacyProductTypeIdsPresent(db: Db): Promise<boolean> {
	const probes = await Promise.all([
		db
			.select({ id: schema.productTemplates.id })
			.from(schema.productTemplates)
			.where(inArray(schema.productTemplates.materialType, LEGACY_PRODUCT_TYPE_IDS))
			.limit(1)
			.get(),
		db
			.select({ id: schema.templates.id })
			.from(schema.templates)
			.where(inArray(schema.templates.materialType, LEGACY_PRODUCT_TYPE_IDS))
			.limit(1)
			.get(),
		db
			.select({ id: schema.designItems.id })
			.from(schema.designItems)
			.where(inArray(schema.designItems.materialType, LEGACY_PRODUCT_TYPE_IDS))
			.limit(1)
			.get(),
		db
			.select({ id: schema.productTemplates.id })
			.from(schema.productTemplates)
			.where(
				sql`(${sql.join(
					LEGACY_PRODUCT_TYPE_IDS.map(
						(id) =>
							// Quoted token so "double_end_main_label" does not match "main_label".
							sql`${schema.productTemplates.suiteMaterialsJson} LIKE ${'%"' + id + '"%'}`,
					),
					sql` OR `,
				)})`,
			)
			.limit(1)
			.get(),
		db
			.select({ id: schema.styleSuites.id })
			.from(schema.styleSuites)
			.where(
				sql`(${sql.join(
					LEGACY_PRODUCT_TYPE_IDS.map(
						(id) =>
							sql`${schema.styleSuites.materialsJson} LIKE ${'%"' + id + '"%'}`,
					),
					sql` OR `,
				)})`,
			)
			.limit(1)
			.get(),
	]);
	return probes.some(Boolean);
}

/** Remap legacy material_type IDs (main_label / hangtag …) → 四类缝制类型 */
async function migrateLegacyProductTypeIds(db: Db): Promise<void> {
	if (legacyMigrationCheckedClean) return;
	if (!(await legacyProductTypeIdsPresent(db))) {
		legacyMigrationCheckedClean = true;
		return;
	}

	for (const [from, to] of LEGACY_PRODUCT_TYPE_PAIRS) {
		await db.run(
			sql`UPDATE product_templates SET material_type = ${to} WHERE material_type = ${from}`,
		);
		await db.run(
			sql`UPDATE templates SET material_type = ${to} WHERE material_type = ${from}`,
		);
		await db.run(
			sql`UPDATE template_relations SET material_type = ${to} WHERE material_type = ${from}`,
		);
		await db.run(
			sql`UPDATE parameter_schemas SET material_type = ${to}, id = ${`schema-${to}`} WHERE material_type = ${from}`,
		);
		await db.run(
			sql`UPDATE design_items SET material_type = ${to} WHERE material_type = ${from}`,
		);
	}
	for (const [from, to] of LEGACY_PRODUCT_TYPE_PAIRS) {
		await db.run(
			sql`UPDATE product_templates SET suite_materials_json = REPLACE(suite_materials_json, ${JSON.stringify(from)}, ${JSON.stringify(to)}) WHERE suite_materials_json LIKE ${"%" + from + "%"}`,
		);
		await db.run(
			sql`UPDATE style_suites SET materials_json = REPLACE(materials_json, ${JSON.stringify(from)}, ${JSON.stringify(to)}) WHERE materials_json LIKE ${"%" + from + "%"}`,
		);
	}
	legacyMigrationCheckedClean = true;
}

const SUITE_ORDER_RANK: Record<MaterialType, number> = {
	double_end_main_label: 0,
	single_end_main_label: 1,
	single_end_size_label: 2,
	single_end_care_label: 3,
};

let legacyAlignmentRepaired = false;

function inferMaterialIdForLegacyTemplate(
	defaultMaterial: string,
	materialType: MaterialType,
	materialsByName: Map<string, string>,
	materialIds: Set<string>,
): string | null {
	const raw = defaultMaterial.trim();
	if (raw && materialsByName.has(raw)) {
		return materialsByName.get(raw)!;
	}
	const lower = raw.toLowerCase();
	const pick = (...candidates: string[]) =>
		candidates.find((id) => materialIds.has(id)) ?? null;
	if (raw.includes("棉") || lower.includes("cotton")) {
		return pick("mat-cotton-label", "mat-damask-woven");
	}
	if (
		raw.includes("缎") ||
		raw.includes("洗标带") ||
		raw.includes("印唛") ||
		lower.includes("satin")
	) {
		if (materialType === "single_end_care_label") {
			return pick("mat-satin-care", "mat-satin-label");
		}
		if (materialType === "single_end_size_label") {
			return pick("mat-narrow-satin", "mat-satin-label");
		}
		return pick("mat-satin-label", "mat-damask-woven");
	}
	if (raw.includes("再生") || raw.includes("环保") || lower.includes("recycled")) {
		return pick("mat-recycled-poly", "mat-damask-woven");
	}
	if (
		raw.includes("高密") ||
		raw.includes("提花") ||
		lower.includes("high-density") ||
		lower.includes("damask")
	) {
		if (raw.includes("高密")) {
			return pick("mat-high-density", "mat-damask-woven");
		}
		return pick("mat-damask-woven", "mat-high-density");
	}
	if (raw.includes("涤纶") || raw.includes("织唛") || lower.includes("poly")) {
		return pick("mat-poly-damask", "mat-damask-woven");
	}
	if (materialType === "single_end_care_label") {
		return pick("mat-satin-care", "mat-satin-label");
	}
	if (materialType === "single_end_size_label") {
		return pick("mat-narrow-satin", "mat-poly-damask", "mat-damask-woven");
	}
	return pick("mat-high-density", "mat-damask-woven", "mat-poly-damask");
}

async function repairLegacyCatalogAlignment(db: Db): Promise<void> {
	if (legacyAlignmentRepaired) return;
	const [matRows, tplRows, suiteRows] = await Promise.all([
		db.select({ id: schema.materials.id, name: schema.materials.name }).from(schema.materials).all(),
		db.select().from(schema.productTemplates).all(),
		db.select().from(schema.styleSuites).all(),
	]);
	const materialIds = new Set(matRows.map((m) => m.id));
	const materialsByName = new Map(matRows.map((m) => [m.name.trim(), m.id]));

	// A. Backfill missing materialId on non-placeholder templates
	for (const row of tplRows) {
		if (row.isPlaceholder || (row.materialId && row.materialId.trim())) continue;
		const mt = migrateLegacyMaterialType(row.materialType);
		const target = inferMaterialIdForLegacyTemplate(
			row.defaultMaterial,
			mt,
			materialsByName,
			materialIds,
		);
		if (target) {
			await db
				.update(schema.productTemplates)
				.set({ materialId: target })
				.where(eq(schema.productTemplates.id, row.id));
			row.materialId = target;
		}
	}

	// B. Repair broken suites containing placeholder members, duplicate materialTypes, or misordered members
	const tplById = new Map(tplRows.map((t) => [t.id, t]));
	const publishedNonPlaceholder = tplRows.filter(
		(t) => t.status === "published" && !t.isPlaceholder,
	);
	for (const suite of suiteRows) {
		const rawIds = parseJson<string[]>(suite.memberTemplateIdsJson, []);
		const rawMaterials = parseJson<string[]>(suite.materialsJson, []).map((m) =>
			migrateLegacyMaterialType(m),
		);
		const suiteTags = parseJson<string[]>(suite.styleTagsJson, []);
		const hasPlaceholder = rawIds.some((id) => tplById.get(id)?.isPlaceholder);
		const hasDuplicateMaterial = new Set(rawMaterials).size !== rawMaterials.length;
		const memberTpls = rawIds
			.map((id) => tplById.get(id))
			.filter((t): t is NonNullable<typeof t> => Boolean(t));
		const memberMaterials = memberTpls.map((t) =>
			migrateLegacyMaterialType(t.materialType),
		);
		const hasMain = memberMaterials.some(
			(mt) => mt === "double_end_main_label" || mt === "single_end_main_label",
		);
		const mainNotFirst =
			hasMain &&
			rawMaterials.length > 0 &&
			rawMaterials[0] !== "double_end_main_label" &&
			rawMaterials[0] !== "single_end_main_label";

		if (!hasPlaceholder && !hasDuplicateMaterial && !mainNotFirst) {
			continue;
		}

		const byType = new Map<MaterialType, typeof tplRows[number]>();
		for (const member of memberTpls) {
			if (member.isPlaceholder) continue;
			const mt = migrateLegacyMaterialType(member.materialType);
			let chosen = member;
			if (hasPlaceholder && suiteTags.length > 0) {
				const memberTags = parseJson<string[]>(member.styleTagsJson, []);
				const matchesSuite = memberTags.some((tag) => suiteTags.includes(tag));
				if (!matchesSuite) {
					const better = publishedNonPlaceholder.find(
						(cand) =>
							migrateLegacyMaterialType(cand.materialType) === mt &&
							parseJson<string[]>(cand.styleTagsJson, []).some((tag) =>
								suiteTags.includes(tag),
							),
					);
					if (better) chosen = better;
				}
			}
			const existing = byType.get(mt);
			if (!existing) {
				byType.set(mt, chosen);
			} else if (suiteTags.length > 0) {
				const existingMatch = parseJson<string[]>(existing.styleTagsJson, []).some(
					(tag) => suiteTags.includes(tag),
				);
				const chosenMatch = parseJson<string[]>(chosen.styleTagsJson, []).some(
					(tag) => suiteTags.includes(tag),
				);
				if (!existingMatch && chosenMatch) byType.set(mt, chosen);
			}
		}

		const sortedEntries = Array.from(byType.entries()).sort(
			([mtA], [mtB]) => (SUITE_ORDER_RANK[mtA] ?? 9) - (SUITE_ORDER_RANK[mtB] ?? 9),
		);
		if (sortedEntries.length > 0) {
			await db
				.update(schema.styleSuites)
				.set({
					memberTemplateIdsJson: JSON.stringify(
						sortedEntries.map(([, tpl]) => tpl.id),
					),
					materialsJson: JSON.stringify(sortedEntries.map(([mt]) => mt)),
					updatedAt: new Date(),
				})
				.where(eq(schema.styleSuites.id, suite.id));
		}
	}

	legacyAlignmentRepaired = true;
}

export async function ensureCatalogReady(db: Db): Promise<void> {
	if (catalogReadyPromise) return catalogReadyPromise;
	catalogReadyPromise = (async () => {
		await ensureProductTemplateSewingColumns(db);
		await migrateLegacyProductTypeIds(db);
		await ensureParameterSchemas(db);
		await ensureProductTypeDefinitions(db);
		await ensureStandardWovenMaterials(db);
		await seedMaterialsIfEmpty(db);
		await seedRetailGoodsIfEmpty(db);
		await seedCatalogFromMock(db);
		await repairLegacyCatalogAlignment(db);
	})().catch((err) => {
		catalogReadyPromise = null;
		throw err;
	});
	return catalogReadyPromise;
}

async function loadPublishedCatalog(db: Db): Promise<{
	styles: StyleCard[];
	suites: SuiteCard[];
}> {
	if (publishedCatalogCache) return publishedCatalogCache;
	if (!publishedCatalogLoad) {
		publishedCatalogLoad = (async () => {
			await ensureCatalogReady(db);
			const [styleRows, suiteRows] = await Promise.all([
				db
					.select()
					.from(schema.productTemplates)
					.where(
						and(
							eq(schema.productTemplates.status, "published"),
							eq(schema.productTemplates.isPlaceholder, false),
						),
					),
				db
					.select()
					.from(schema.styleSuites)
					.where(eq(schema.styleSuites.status, "published")),
			]);
			const result = {
				styles: styleRows.map(rowToStyleCard),
				suites: suiteRows.map(rowToSuiteCard),
			};
			publishedCatalogCache = result;
			return result;
		})().catch((err) => {
			publishedCatalogLoad = null;
			throw err;
		});
	}
	return publishedCatalogLoad;
}

export async function listPublishedStyles(db: Db): Promise<StyleCard[]> {
	const { styles } = await loadPublishedCatalog(db);
	return styles;
}

export async function listPublishedSuites(db: Db): Promise<SuiteCard[]> {
	const { suites } = await loadPublishedCatalog(db);
	return suites;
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
	if (!row || row.status !== "published" || row.isPlaceholder) return undefined;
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

function sanitizeUploadFileName(name: string): string {
	return name.replace(/[^\w.\-()+\u4e00-\u9fff]/g, "_").replace(/\.{2,}/g, "_").slice(0, 120);
}

export async function uploadBlankLabelPhysicalCaseImage(
	db: Db,
	env: Env,
	templateId: string,
	file: File,
): Promise<ProductTemplateRecord> {
	await ensureCatalogReady(db);
	const row = await db
		.select()
		.from(schema.productTemplates)
		.where(eq(schema.productTemplates.id, templateId))
		.get();
	if (!row) throw new Error("template_not_found");
	if (!env.FILES) throw new Error("files_binding_missing");
	const type = file.type || "application/octet-stream";
	if (!type.startsWith("image/")) throw new Error("image_required");
	const materialType = migrateLegacyMaterialType(row.materialType);
	const sewing = parseSewingSpec(row.sewingSpecJson, materialType, row);
	const safeName = sanitizeUploadFileName(file.name || "physical-case.png");
	const assetKey = `blank-labels/${templateId}/physical-case/${PRIVATE_SAMPLE_SCOPE}/${crypto.randomUUID()}-${safeName}`;
	await env.FILES.put(assetKey, file.stream(), {
		httpMetadata: { contentType: type },
	});
	const nextSpec: TemplateSewingSpecValues = {
		...sewing,
		diagramAssetKeys: {
			...sewing.diagramAssetKeys,
			[BLANK_LABEL_PHYSICAL_CASE_SLOT]: assetKey,
		},
	};
	if (row.status === "published") {
		delete nextSpec.sampleReference;
	}
	const [saved] = await db
		.update(schema.productTemplates)
		.set({
			sewingSpecJson: JSON.stringify(row.status === "published" ? publishSampleAsset(nextSpec) : nextSpec),
			updatedAt: new Date(),
		})
		.where(and(
			eq(schema.productTemplates.id, templateId),
			eq(schema.productTemplates.sewingSpecJson, row.sewingSpecJson),
			eq(schema.productTemplates.status, row.status),
		))
		.returning({ id: schema.productTemplates.id });
	if (!saved) {
		await env.FILES.delete(assetKey).catch(() => undefined);
		throw new Error("sample_draft_changed");
	}
	invalidatePublishedCatalogCache();
	const updated = await getAdminTemplate(db, templateId);
	if (!updated) throw new Error("template_not_found");
	return updated;
}

export async function clearBlankLabelPhysicalCaseImage(
	db: Db,
	templateId: string,
): Promise<ProductTemplateRecord> {
	await ensureCatalogReady(db);
	const row = await db
		.select()
		.from(schema.productTemplates)
		.where(eq(schema.productTemplates.id, templateId))
		.get();
	if (!row) throw new Error("template_not_found");
	if (row.status === "published") {
		throw new Error("cannot_remove_published_sample_image");
	}
	const materialType = migrateLegacyMaterialType(row.materialType);
	const sewing = parseSewingSpec(row.sewingSpecJson, materialType, row);
	const diagramAssetKeys = { ...sewing.diagramAssetKeys };
	delete diagramAssetKeys[BLANK_LABEL_PHYSICAL_CASE_SLOT];
	const nextSpec: TemplateSewingSpecValues = {
		...sewing,
		diagramAssetKeys,
	};
	// Preserve publicSampleAssetKeys so existing customer projects keep reading published references.
	delete nextSpec.sampleReference;
	await db
		.update(schema.productTemplates)
		.set({
			sewingSpecJson: JSON.stringify(nextSpec),
			updatedAt: new Date(),
		})
		.where(eq(schema.productTemplates.id, templateId));
	invalidatePublishedCatalogCache();
	const updated = await getAdminTemplate(db, templateId);
	if (!updated) throw new Error("template_not_found");
	return updated;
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

	const sewingSpec = tplRow
		? parseSewingSpec(tplRow.sewingSpecJson, style.materialType, tplRow)
		: undefined;

	return buildStyleDetail(style, {
		templateVersion: tplRow?.activeVersion,
		presets,
		parameterSchema,
		productTypeSpec,
		relations,
		relatedStylesById,
		sewingSpec,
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