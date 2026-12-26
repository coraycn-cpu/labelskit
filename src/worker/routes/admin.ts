import { and, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { BLANK_LABEL_PHYSICAL_CASE_SLOT, physicalCaseAssetKeyFromSpec, publishSampleAsset } from "../../shared/blank-label";
import type { SampleAnalysisResult, SampleDraftGuard } from "../../shared/sample-analysis";
import type {
	MaterialType,
	StylePreview,
	StyleTag,
	GarmentType,
} from "../../shared/catalog";
import type { DesignItemParams } from "../../shared/design";
import {
	buildProductTypesApiPayload,
	deleteProductTypePresetParamImage,
	ProductTypeDefinitionsStorageError,
	updateProductTypeDefinition,
	uploadProductTypePresetParamImage,
	validateProductTypePatch,
	resetProductTypeToCode,
} from "../catalog/product-types-store";
import {
	createMaterial,
	deleteMaterial,
	getMaterial,
	listMaterials,
	updateMaterial,
	uploadMaterialImage,
} from "../catalog/materials-store";
import {
	createRetailGood,
	deleteRetailGood,
	listRetailGoods,
	listRetailOrders,
	patchRetailOrderStatus,
	updateRetailGood,
	uploadRetailGoodImage,
} from "../catalog/retail-goods-store";
import type { RetailOrderStatus } from "../../shared/retail-goods";
import type { MaterialWritableBody } from "../../shared/materials";
import { listProjectEntries } from "./projects";
import {
	migrateLegacyMaterialType,
	PRODUCT_TYPE_IDS,
} from "../../shared/catalog";
import {
	defaultFoldLabelForTaxonomy,
	defaultTemplateSewingSpec,
	normalizeTemplateSewingSpec,
	resolveWovenTaxonomyFromSpec,
	syncMaterialTypeFromTaxonomy,
} from "../../shared/sewing-spec";
import {
	INSTALL_PLACEMENT_LABELS,
	isFixMethod,
	isLabelKind,
	taxonomyPublishErrors,
} from "../../shared/woven-taxonomy";
import { buildBlankLabelPreview } from "../../shared/blank-label-preview";
import { resolveSchematicFaceLayout } from "../../shared/schematic-face-layout";
import { SUITE_ROLE_ORDER, suiteRoleFor } from "../../shared/suite-roles";
import type {
	ParameterPresetRecord,
	PublishCheckResult,
} from "../../shared/template-admin";
import { runPublishCheck } from "../catalog/publish-check";
import {
	clearBlankLabelPhysicalCaseImage,
	ensureCatalogReady,
	getAdminTemplate,
	getActiveVersion,
	getParameterSchema,
	invalidatePublishedCatalogCache,
	listAdminSuites,
	listAdminTemplates,
	listAllParameterSchemas,
	listPresetsForTemplate,
	listRelationsForTemplate,
	newId,
	rowToProductTemplate,
	uploadBlankLabelPhysicalCaseImage,
} from "../catalog/store";
import { getResolvedProductTypeSpec, listResolvedProductTypeSpecs } from "../catalog/product-types-store";
import {
	inferSample,
	isSampleVisionMime,
	ownedSampleAsset,
	SAMPLE_VISION_MAX_BYTES,
	validSampleImageHeader,
	validSampleReference,
	validateSampleFindings,
	visionMaterialOptions,
	type SampleVisionEnv,
} from "../ai/sample-vision";
import { createDb, schema } from "../db";
import {
	adminTokenConfigured,
	requireAdminToken,
} from "../middleware/admin-auth";

export const adminRoutes = new Hono<{ Bindings: SampleVisionEnv }>();

function finalizeSewingSpecForWrite(
	materialType: MaterialType,
	spec: import("../../shared/sewing-spec").TemplateSewingSpecValues,
): import("../../shared/sewing-spec").TemplateSewingSpecValues {
	const normalized = normalizeTemplateSewingSpec(materialType, spec);
	const taxonomy = resolveWovenTaxonomyFromSpec(materialType, normalized);
	const next = {
		...normalized,
		...taxonomy,
	};
	if (taxonomy.labelKind !== "size") {
		delete next.sizePipMm;
	}
	return next;
}

adminRoutes.get("/auth-status", (c) => {
	c.header("Cache-Control", "no-store");
	return c.json({
		required: true,
		configured: adminTokenConfigured(c.env),
		env: c.env.APP_ENV,
	});
});

adminRoutes.use("/*", requireAdminToken);

adminRoutes.get("/materials", async (c) => {
	const db = createDb(c.env.DB);
	await ensureCatalogReady(db);
	const materials = await listMaterials(db);
	return c.json({ materials });
});

adminRoutes.get("/materials/:id", async (c) => {
	const db = createDb(c.env.DB);
	const material = await getMaterial(db, c.req.param("id"));
	if (!material) return c.json({ error: "material_not_found" }, 404);
	return c.json({ material });
});

adminRoutes.post("/materials", async (c) => {
	const db = createDb(c.env.DB);
	const body = await c.req.json<MaterialWritableBody>();
	try {
		const material = await createMaterial(db, body);
		invalidatePublishedCatalogCache();
		return c.json({ material }, 201);
	} catch (err) {
		const msg = err instanceof Error ? err.message : "material_create_failed";
		const status = msg === "slug_already_exists" ? 409 : 400;
		return c.json({ error: msg }, status);
	}
});

adminRoutes.patch("/materials/:id", async (c) => {
	const db = createDb(c.env.DB);
	const body = await c.req.json<MaterialWritableBody>();
	try {
		const material = await updateMaterial(db, c.req.param("id"), body);
		invalidatePublishedCatalogCache();
		return c.json({ material });
	} catch (err) {
		const msg = err instanceof Error ? err.message : "material_update_failed";
		const status =
			msg === "material_not_found"
				? 404
				: msg === "slug_already_exists"
					? 409
					: 400;
		return c.json({ error: msg }, status);
	}
});

adminRoutes.delete("/materials/:id", async (c) => {
	const db = createDb(c.env.DB);
	try {
		await deleteMaterial(db, c.req.param("id"));
		invalidatePublishedCatalogCache();
		return c.json({ ok: true });
	} catch (err) {
		const msg = err instanceof Error ? err.message : "material_delete_failed";
		const status = msg === "material_in_use" ? 409 : 400;
		return c.json({ error: msg }, status);
	}
});

adminRoutes.post("/materials/:id/image", async (c) => {
	const db = createDb(c.env.DB);
	const id = c.req.param("id");
	const form = await c.req.parseBody();
	const file = form.file;
	if (!(file instanceof File)) {
		return c.json({ error: "file_required" }, 400);
	}
	try {
		await ensureCatalogReady(db);
		const material = await uploadMaterialImage(db, c.env, id, file);
		invalidatePublishedCatalogCache();
		return c.json({ material });
	} catch (err) {
		const msg = err instanceof Error ? err.message : "upload_failed";
		if (msg === "files_binding_missing") return c.json({ error: msg }, 503);
		if (msg === "material_not_found") return c.json({ error: msg }, 404);
		if (msg === "image_required") return c.json({ error: msg }, 400);
		throw err;
	}
});

adminRoutes.get("/templates", async (c) => {
	const db = createDb(c.env.DB);
	await ensureCatalogReady(db);
	const templates = await listAdminTemplates(db);
	return c.json({ templates });
});

adminRoutes.get("/templates/:id", async (c) => {
	const db = createDb(c.env.DB);
	const templateId = c.req.param("id");
	const template = await getAdminTemplate(db, templateId);
	if (!template) return c.json({ error: "template_not_found" }, 404);
	const version = await getActiveVersion(db, templateId);
	const presets = await listPresetsForTemplate(db, templateId);
	const relations = await listRelationsForTemplate(db, templateId);
	const paramSchema = await getParameterSchema(db, template.materialType);
	return c.json({
		template,
		version,
		presets,
		relations,
		schema: paramSchema,
	});
});

interface TemplateBody {
	slug?: string;
	name?: string;
	materialType?: MaterialType;
	materialId?: string | null;
	styleTags?: StyleTag[];
	garmentTypes?: GarmentType[];
	preview?: StylePreview;
	defaultMaterial?: string;
	defaultSize?: string;
	defaultFold?: string;
	defaultSewPlacement?: string;
	sewingSpec?: import("../../shared/sewing-spec").TemplateSewingSpecValues;
	moq?: number;
	referencePriceCents?: number;
	supportsSuite?: boolean;
	suiteMaterials?: MaterialType[];
	isPlaceholder?: boolean;
	sampleDraftGuard?: SampleDraftGuard;
}

adminRoutes.post("/templates", async (c) => {
	const db = createDb(c.env.DB);
	const body = await c.req.json<TemplateBody>();
	if (!body.name || !body.materialType) {
		return c.json({ error: "name_and_material_required" }, 400);
	}
	const id = newId("tpl");
	const slugFromName = body.name
		.toLowerCase()
		.replace(/\s+/g, "-")
		.replace(/[^a-z0-9-]/g, "")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "")
		.slice(0, 48);
	const slug =
		body.slug?.trim() ||
		slugFromName ||
		`label-${id.replace(/^tpl-/, "").slice(0, 12)}`;
	const versionId = newId("tv");
	const now = new Date();

	const baseMt = body.materialType ?? "double_end_main_label";
	const sewingSpec = finalizeSewingSpecForWrite(
		baseMt,
		body.sewingSpec ?? defaultTemplateSewingSpec(baseMt),
	);
	delete sewingSpec.publicSampleAssetKeys;
	delete sewingSpec.sampleReference;
	const materialType = syncMaterialTypeFromTaxonomy(
		resolveWovenTaxonomyFromSpec(baseMt, sewingSpec),
	);
	const defaultFold =
		body.defaultFold ?? defaultFoldLabelForTaxonomy(
			resolveWovenTaxonomyFromSpec(materialType, sewingSpec),
		);
	const defaultPlacement =
		body.defaultSewPlacement ??
		INSTALL_PLACEMENT_LABELS[
			resolveWovenTaxonomyFromSpec(materialType, sewingSpec)
				.installPlacement
		];
	try {
		await db.insert(schema.productTemplates).values({
			id,
			slug,
			name: body.name,
			materialType,
			materialId: body.materialId ?? null,
			styleTagsJson: JSON.stringify(body.styleTags ?? ["minimal"]),
			garmentTypesJson: JSON.stringify(body.garmentTypes ?? ["tee"]),
			previewJson: JSON.stringify(
				body.preview ?? { brandMark: body.name, tone: "paper" },
			),
			defaultMaterial: body.defaultMaterial ?? "",
			defaultSize:
				body.defaultSize ??
				`${sewingSpec.finishedWidthMm}×${sewingSpec.finishedHeightMm}mm`,
			defaultFold,
			defaultSewPlacement: defaultPlacement,
			sewingSpecJson: JSON.stringify(sewingSpec),
			moq: body.moq ?? 50,
			referencePriceCents: body.referencePriceCents ?? 0,
			supportsSuite: body.supportsSuite ?? false,
			suiteMaterialsJson: JSON.stringify(body.suiteMaterials ?? []),
			isPlaceholder: body.isPlaceholder ?? false,
			status: "draft",
			activeVersionId: versionId,
			activeVersion: 1,
			createdAt: now,
			updatedAt: now,
		});

		await db.insert(schema.templateVersions).values({
			id: versionId,
			templateId: id,
			version: 1,
			status: "draft",
			changelog: "初始版本",
		});

		await db.insert(schema.parameterPresets).values({
			id: newId("pp"),
			templateId: id,
			versionId,
			name: "默认方案",
			kind: "default",
			isDefault: true,
			itemParamsJson: JSON.stringify({
				material: body.defaultMaterial ?? "",
				foldMethod: defaultFold,
				sewPlacement: defaultPlacement || sewingSpec.sewPlacement || "",
				finishedWidthMm: sewingSpec.finishedWidthMm,
				finishedHeightMm: sewingSpec.finishedHeightMm,
				foldBackMm: sewingSpec.foldBackMm,
				sizePipMm: sewingSpec.sizePipMm,
				seamAllowanceMm: sewingSpec.seamAllowanceMm,
			}),
			displaySize:
				body.defaultSize ??
				`${sewingSpec.finishedWidthMm}×${sewingSpec.finishedHeightMm}mm`,
			displayMaterial: body.defaultMaterial,
			sortOrder: 0,
		});

		await db.insert(schema.templates).values({
			id,
			slug,
			name: body.name,
			materialType,
			status: "draft",
			defaultParamsJson: "{}",
		});
	} catch (err) {
		if (/UNIQUE constraint failed/i.test(String(err instanceof Error ? err.message : err))) {
			return c.json({ error: "slug_already_exists" }, 409);
		}
		throw err;
	}

	const template = await getAdminTemplate(db, id);
	return c.json({ template }, 201);
});

adminRoutes.patch("/templates/:id", async (c) => {
	const db = createDb(c.env.DB);
	const templateId = c.req.param("id");
	const body = await c.req.json<TemplateBody>();
	const existing = await db
		.select()
		.from(schema.productTemplates)
		.where(eq(schema.productTemplates.id, templateId))
		.get();
	if (!existing) return c.json({ error: "template_not_found" }, 404);
	const stored = rowToProductTemplate(existing);
	const currentAsset = physicalCaseAssetKeyFromSpec(stored.sewingSpec);
	const guard = body.sampleDraftGuard;
	if (guard !== undefined && (
		existing.status !== "draft" || !guard || !currentAsset ||
		guard.assetKey !== currentAsset || guard.templateUpdatedAt !== stored.updatedAt
	)) {
		return c.json({ error: "sample_draft_changed" }, 409);
	}

	const patch: Partial<typeof schema.productTemplates.$inferInsert> = {
		updatedAt: new Date(),
	};
	if (body.slug != null) patch.slug = body.slug;
	if (body.name != null) patch.name = body.name;
	if (body.materialType != null) patch.materialType = body.materialType;
	if (body.styleTags != null) patch.styleTagsJson = JSON.stringify(body.styleTags);
	if (body.garmentTypes != null) {
		patch.garmentTypesJson = JSON.stringify(body.garmentTypes);
	}
	if (body.preview != null) patch.previewJson = JSON.stringify(body.preview);
	if (body.defaultMaterial != null) patch.defaultMaterial = body.defaultMaterial;
	if (body.defaultSize != null) patch.defaultSize = body.defaultSize;
	if (body.defaultFold != null) patch.defaultFold = body.defaultFold;
	if (body.defaultSewPlacement != null) {
		patch.defaultSewPlacement = body.defaultSewPlacement;
	}
	if (body.materialId !== undefined) patch.materialId = body.materialId;
	if (body.sewingSpec != null) {
		const mt = migrateLegacyMaterialType(
			body.materialType ?? existing.materialType,
		);
		const mergedSpec = finalizeSewingSpecForWrite(mt, { ...body.sewingSpec });
		// The existing upload endpoint is the only writer of physical-case R2 keys.
		const diagramKeys = { ...mergedSpec.diagramAssetKeys };
		delete diagramKeys[BLANK_LABEL_PHYSICAL_CASE_SLOT];
		if (currentAsset) diagramKeys[BLANK_LABEL_PHYSICAL_CASE_SLOT] = currentAsset;
		mergedSpec.diagramAssetKeys = diagramKeys;
		mergedSpec.publicSampleAssetKeys = stored.sewingSpec.publicSampleAssetKeys;
		const reference = body.sewingSpec.sampleReference;
		const previousReference = stored.sewingSpec.sampleReference;
		if (reference !== undefined && JSON.stringify(reference) !== JSON.stringify(previousReference)) {
			if (!guard || !validSampleReference(reference) || reference.assetKey !== currentAsset) {
				return c.json({ error: "sample_reference_invalid" }, 400);
			}
			mergedSpec.sampleReference = {
				assetKey: reference.assetKey,
				printedText: reference.printedText,
				composition: reference.composition,
				iconIds: reference.iconIds,
			};
		} else {
			mergedSpec.sampleReference = previousReference;
		}
		if (mergedSpec.finishedWidthMm && mergedSpec.finishedHeightMm) {
			const primaryPreset = {
				label: `${mergedSpec.finishedWidthMm}×${mergedSpec.finishedHeightMm}`,
				widthMm: mergedSpec.finishedWidthMm,
				heightMm: mergedSpec.finishedHeightMm,
			};
			const existingPresets = mergedSpec.sizePresets ?? [];
			const dimsChanged =
				mergedSpec.finishedWidthMm !== stored.sewingSpec.finishedWidthMm ||
				mergedSpec.finishedHeightMm !== stored.sewingSpec.finishedHeightMm;
			if (existingPresets.length === 0) {
				mergedSpec.sizePresets = [primaryPreset];
			} else if (dimsChanged) {
				if (existingPresets.length <= 1) {
					mergedSpec.sizePresets = [primaryPreset];
				} else {
					const rest = existingPresets.filter(
						(p) =>
							p.widthMm !== mergedSpec.finishedWidthMm ||
							p.heightMm !== mergedSpec.finishedHeightMm,
					);
					mergedSpec.sizePresets = [primaryPreset, ...rest];
				}
			}
		}
		patch.sewingSpecJson = JSON.stringify(mergedSpec);
		const taxonomy = resolveWovenTaxonomyFromSpec(mt, mergedSpec);
		const materialType = syncMaterialTypeFromTaxonomy(taxonomy);
		patch.materialType = materialType;
		if (guard) {
			const { finishedWidthMm: widthMm, finishedHeightMm: heightMm } = mergedSpec;
			const { dimensionBounds } = await getResolvedProductTypeSpec(db, materialType);
			const inRange = (value: number, bounds: { min: number; max: number }) =>
				Number.isFinite(value) && value >= bounds.min && value <= bounds.max;
			if (!inRange(widthMm, dimensionBounds.finishedWidthMm) || !inRange(heightMm, dimensionBounds.finishedHeightMm)) {
				return c.json({ error: "sample_dimensions_invalid" }, 400);
			}
			const presets = mergedSpec.sizePresets ?? [];
			if (!presets.some((size) => size.widthMm === widthMm && size.heightMm === heightMm)) {
				mergedSpec.sizePresets = [{ label: `${widthMm}×${heightMm}`, widthMm, heightMm }, ...presets];
				patch.sewingSpecJson = JSON.stringify(mergedSpec);
			}
		}
		if (body.defaultFold == null) {
			patch.defaultFold = defaultFoldLabelForTaxonomy(taxonomy);
		}
		if (body.defaultSewPlacement == null) {
			patch.defaultSewPlacement =
				INSTALL_PLACEMENT_LABELS[taxonomy.installPlacement];
		}
		if (body.sewingSpec.sewPlacement && body.defaultSewPlacement == null) {
			patch.defaultSewPlacement = body.sewingSpec.sewPlacement;
		}
		if (
			body.sewingSpec.finishedWidthMm &&
			body.sewingSpec.finishedHeightMm &&
			body.defaultSize == null
		) {
			patch.defaultSize = `${body.sewingSpec.finishedWidthMm}×${body.sewingSpec.finishedHeightMm}mm`;
		}
	}
	if (body.moq != null) patch.moq = body.moq;
	if (body.referencePriceCents != null) {
		patch.referencePriceCents = body.referencePriceCents;
	}
	if (body.supportsSuite != null) patch.supportsSuite = body.supportsSuite;
	if (body.suiteMaterials != null) {
		patch.suiteMaterialsJson = JSON.stringify(body.suiteMaterials);
	}
	if (body.isPlaceholder != null) patch.isPlaceholder = body.isPlaceholder;

	if (existing.status === "published") {
		const candidateRow: typeof existing = {
			...existing,
			slug: patch.slug ?? existing.slug,
			name: patch.name ?? existing.name,
			materialType: patch.materialType ?? existing.materialType,
			materialId: patch.materialId !== undefined ? patch.materialId : existing.materialId,
			defaultMaterial: patch.defaultMaterial ?? existing.defaultMaterial,
			defaultSize: patch.defaultSize ?? existing.defaultSize,
			defaultFold: patch.defaultFold ?? existing.defaultFold,
			defaultSewPlacement: patch.defaultSewPlacement ?? existing.defaultSewPlacement,
			sewingSpecJson: patch.sewingSpecJson ?? existing.sewingSpecJson,
			previewJson: patch.previewJson ?? existing.previewJson,
			moq: patch.moq ?? existing.moq,
			referencePriceCents: patch.referencePriceCents ?? existing.referencePriceCents,
		};
		const candidate = rowToProductTemplate(candidateRow);
		const liveErrors: string[] = [];
		if (!candidate.name.trim()) liveErrors.push("空白标名称不能为空");
		if (!candidate.slug.trim()) liveErrors.push("slug 不能为空");
		if (candidate.moq < 1) liveErrors.push("MOQ 必须大于 0");
		if (candidate.referencePriceCents < 1) {
			liveErrors.push("参考单价必须大于 0（不能为 $0.00）");
		}
		if (
			!candidate.sewingSpec?.finishedWidthMm ||
			!candidate.sewingSpec?.finishedHeightMm
		) {
			liveErrors.push("须填写成品宽×高 (mm)");
		} else {
			const faceLayout = resolveSchematicFaceLayout(
				candidate.materialType,
				candidate.sewingSpec,
				buildBlankLabelPreview(candidate),
			);
			if (!faceLayout.printable) {
				liveErrors.push(
					"成品尺寸、折位或缝份导致正面可印区不足，请调大尺寸或减小折位/缝份",
				);
			}
		}
		const candTaxonomy = resolveWovenTaxonomyFromSpec(
			candidate.materialType,
			candidate.sewingSpec,
		);
		liveErrors.push(
			...taxonomyPublishErrors(
				candTaxonomy,
				candidate.materialId,
				candidate.defaultMaterial,
			),
		);
		if (liveErrors.length > 0) {
			return c.json({ error: "published_template_invalid", errors: liveErrors }, 400);
		}
	}

	let saved: { id: string } | undefined;
	try {
		[saved] = await db
			.update(schema.productTemplates)
			.set(patch)
			.where(guard ? and(
				eq(schema.productTemplates.id, templateId),
				eq(schema.productTemplates.status, "draft"),
				eq(schema.productTemplates.updatedAt, existing.updatedAt),
				eq(schema.productTemplates.sewingSpecJson, existing.sewingSpecJson),
			) : eq(schema.productTemplates.id, templateId))
			.returning({ id: schema.productTemplates.id });
	} catch (err) {
		if (/UNIQUE constraint failed/i.test(String(err instanceof Error ? err.message : err))) {
			return c.json({ error: "slug_already_exists" }, 409);
		}
		throw err;
	}
	if (!saved) return c.json({ error: guard ? "sample_draft_changed" : "template_not_found" }, guard ? 409 : 404);

	const template = await getAdminTemplate(db, templateId);
	if (template) {
		await db
			.update(schema.templates)
			.set({
				slug: template.slug,
				name: template.name,
				materialType: template.materialType,
				updatedAt: new Date(),
			})
			.where(eq(schema.templates.id, templateId));
		const presets = await listPresetsForTemplate(db, templateId);
		const defaultPreset = presets.find((p) => p.isDefault) ?? presets[0];
		if (defaultPreset) {
			const sewing = template.sewingSpec;
			await db
				.update(schema.parameterPresets)
				.set({
					displaySize: template.defaultSize,
					displayMaterial: template.defaultMaterial,
					itemParamsJson: JSON.stringify({
						...defaultPreset.itemParams,
						material: template.defaultMaterial,
						foldMethod: template.defaultFold,
						sewPlacement:
							template.defaultSewPlacement || sewing.sewPlacement || "",
						finishedWidthMm: sewing.finishedWidthMm,
						finishedHeightMm: sewing.finishedHeightMm,
						foldBackMm: sewing.foldBackMm,
						sizePipMm: sewing.sizePipMm,
						seamAllowanceMm: sewing.seamAllowanceMm,
					}),
				})
				.where(eq(schema.parameterPresets.id, defaultPreset.id));
		}
	}

	invalidatePublishedCatalogCache();
	return c.json({ template });
});

adminRoutes.post("/templates/:id/physical-case-image", async (c) => {
	const db = createDb(c.env.DB);
	const templateId = c.req.param("id");
	const form = await c.req.parseBody();
	const file = form.file;
	if (!(file instanceof File)) {
		return c.json({ error: "file_required" }, 400);
	}
	try {
		await ensureCatalogReady(db);
		const template = await uploadBlankLabelPhysicalCaseImage(
			db,
			c.env,
			templateId,
			file,
		);
		return c.json({ template });
	} catch (err) {
		const msg = err instanceof Error ? err.message : "upload_failed";
		if (msg === "files_binding_missing") return c.json({ error: msg }, 503);
		if (msg === "template_not_found") return c.json({ error: msg }, 404);
		if (msg === "image_required") return c.json({ error: msg }, 400);
		if (msg === "sample_draft_changed") return c.json({ error: msg }, 409);
		throw err;
	}
});

adminRoutes.get("/templates/:id/physical-case-image", async (c) => {
	if (!c.env.FILES) return c.json({ error: "files_binding_missing" }, 503);
	const template = await getAdminTemplate(createDb(c.env.DB), c.req.param("id"));
	const key = template && physicalCaseAssetKeyFromSpec(template.sewingSpec);
	if (!key || key !== c.req.query("key")) return c.json({ error: "sample_image_missing" }, 404);
	const image = await c.env.FILES.get(key);
	if (!image) return c.json({ error: "sample_image_missing" }, 404);
	const headers = new Headers();
	image.writeHttpMetadata(headers);
	headers.set("Cache-Control", "no-store");
	headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
	headers.set("X-Content-Type-Options", "nosniff");
	return new Response(image.body, { headers });
});

adminRoutes.delete("/templates/:id/physical-case-image", async (c) => {
	const db = createDb(c.env.DB);
	const templateId = c.req.param("id");
	try {
		const template = await clearBlankLabelPhysicalCaseImage(db, templateId);
		return c.json({ template });
	} catch (err) {
		const msg = err instanceof Error ? err.message : "delete_failed";
		if (msg === "template_not_found") return c.json({ error: msg }, 404);
		if (msg === "cannot_remove_published_sample_image") {
			return c.json({ error: msg }, 400);
		}
		throw err;
	}
});

adminRoutes.post("/templates/:id/physical-case-analysis", async (c) => {
	c.header("Cache-Control", "no-store");
	const ai = c.env.workersAi;
	if (!ai) return c.json({ error: "sample_ai_not_configured" }, 503);
	if (!c.env.FILES) return c.json({ error: "files_binding_missing" }, 503);
	const db = createDb(c.env.DB);
	const id = c.req.param("id");
	const body: unknown = await c.req.json().catch(() => undefined);
	if (!body || typeof body !== "object" || !("assetKey" in body) || typeof body.assetKey !== "string") {
		return c.json({ error: "sample_image_required" }, 400);
	}
	const readDraft = () => db.select().from(schema.productTemplates)
		.where(eq(schema.productTemplates.id, id)).get();
	const row = await readDraft();
	if (!row) return c.json({ error: "template_not_found" }, 404);
	if (row.status !== "draft") return c.json({ error: "sample_draft_required" }, 409);
	const template = rowToProductTemplate(row);
	const assetKey = physicalCaseAssetKeyFromSpec(template.sewingSpec);
	if (!assetKey) return c.json({ error: "sample_image_required" }, 400);
	if (assetKey !== body.assetKey || !ownedSampleAsset(id, assetKey)) {
		return c.json({ error: "sample_image_mismatch" }, 409);
	}
	// Use the editable form's axes for schema matching without persisting unfinished edits.
	if ("taxonomy" in body) {
		const axes = body.taxonomy;
		if (!axes || typeof axes !== "object" || !("labelKind" in axes) || !("fixMethod" in axes) ||
			typeof axes.labelKind !== "string" || !isLabelKind(axes.labelKind) ||
			typeof axes.fixMethod !== "string" || !isFixMethod(axes.fixMethod)) {
			return c.json({ error: "sample_taxonomy_invalid" }, 400);
		}
		template.sewingSpec = { ...template.sewingSpec, labelKind: axes.labelKind, fixMethod: axes.fixMethod };
	}
	try {
		const image = await c.env.FILES.get(assetKey);
		if (!image) return c.json({ error: "sample_image_missing" }, 404);
		const mime = image.httpMetadata?.contentType;
		if (!isSampleVisionMime(mime) || image.size > SAMPLE_VISION_MAX_BYTES) {
			await image.body.cancel();
			return c.json({ error: "sample_image_unsupported" }, 415);
		}
		const bytes = new Uint8Array(await image.arrayBuffer());
		if (!validSampleImageHeader(mime, bytes)) return c.json({ error: "sample_image_unsupported" }, 415);
		const [materials, specs] = await Promise.all([listMaterials(db), listResolvedProductTypeSpecs(db)]);
		const options = visionMaterialOptions(materials);
		const output = await inferSample(ai, mime, bytes, options);
		const result = validateSampleFindings(output, template, options, specs);
		const current = await readDraft();
		if (!current || current.status !== "draft" ||
			current.updatedAt.getTime() !== row.updatedAt.getTime() || current.sewingSpecJson !== row.sewingSpecJson) {
			return c.json({ error: "sample_draft_changed" }, 409);
		}
		return c.json({ assetKey, templateUpdatedAt: template.updatedAt, ...result } satisfies SampleAnalysisResult);
	} catch (error) {
		if (error instanceof Error && error.message === "sample_ai_invalid_result") {
			return c.json({ error: "sample_ai_invalid_result" }, 502);
		}
		if (error instanceof Error && error.message === "sample_ai_timeout") {
			return c.json({ error: "sample_ai_timeout" }, 504);
		}
		return c.json({ error: "sample_ai_failed" }, 502);
	}
});

adminRoutes.delete("/templates/:id", async (c) => {
	const db = createDb(c.env.DB);
	const templateId = c.req.param("id");
	const row = await db
		.select()
		.from(schema.productTemplates)
		.where(eq(schema.productTemplates.id, templateId))
		.get();
	if (!row) return c.json({ error: "template_not_found" }, 404);
	if (row.status === "published") {
		return c.json({ error: "cannot_delete_published" }, 400);
	}
	await db
		.delete(schema.parameterPresets)
		.where(eq(schema.parameterPresets.templateId, templateId));
	await db
		.delete(schema.templateRelations)
		.where(eq(schema.templateRelations.templateId, templateId));
	await db
		.delete(schema.templateVersions)
		.where(eq(schema.templateVersions.templateId, templateId));
	await db
		.delete(schema.productTemplates)
		.where(eq(schema.productTemplates.id, templateId));
	await db.delete(schema.templates).where(eq(schema.templates.id, templateId));
	return c.json({ ok: true });
});

adminRoutes.post("/templates/:id/presets", async (c) => {
	const db = createDb(c.env.DB);
	const templateId = c.req.param("id");
	const body = await c.req.json<{
		name: string;
		kind?: ParameterPresetRecord["kind"];
		isDefault?: boolean;
		itemParams?: Partial<DesignItemParams>;
		displaySize?: string;
		displayMaterial?: string;
	}>();
	const tpl = await db
		.select()
		.from(schema.productTemplates)
		.where(eq(schema.productTemplates.id, templateId))
		.get();
	if (!tpl?.activeVersionId) return c.json({ error: "template_not_found" }, 404);
	if (body.isDefault) {
		await db
			.update(schema.parameterPresets)
			.set({ isDefault: false })
			.where(
				and(
					eq(schema.parameterPresets.templateId, templateId),
					eq(schema.parameterPresets.versionId, tpl.activeVersionId),
				),
			);
	}
	const id = newId("pp");
	await db.insert(schema.parameterPresets).values({
		id,
		templateId,
		versionId: tpl.activeVersionId,
		name: body.name,
		kind: body.kind ?? "custom",
		isDefault: body.isDefault ?? false,
		itemParamsJson: JSON.stringify(body.itemParams ?? {}),
		displaySize: body.displaySize,
		displayMaterial: body.displayMaterial,
		sortOrder: body.isDefault ? 0 : 10,
	});
	const presets = await listPresetsForTemplate(db, templateId);
	return c.json({ presets }, 201);
});

adminRoutes.patch("/templates/:id/presets/:presetId", async (c) => {
	const db = createDb(c.env.DB);
	const templateId = c.req.param("id");
	const presetId = c.req.param("presetId");
	const body = await c.req.json<{
		name?: string;
		kind?: ParameterPresetRecord["kind"];
		isDefault?: boolean;
		itemParams?: Partial<DesignItemParams>;
		displaySize?: string;
		displayMaterial?: string;
	}>();
	const tpl = await db
		.select()
		.from(schema.productTemplates)
		.where(eq(schema.productTemplates.id, templateId))
		.get();
	if (!tpl?.activeVersionId) return c.json({ error: "template_not_found" }, 404);
	if (body.isDefault) {
		await db
			.update(schema.parameterPresets)
			.set({ isDefault: false })
			.where(
				and(
					eq(schema.parameterPresets.templateId, templateId),
					eq(schema.parameterPresets.versionId, tpl.activeVersionId),
				),
			);
	}
	const patch: Partial<typeof schema.parameterPresets.$inferInsert> = {};
	if (body.name != null) patch.name = body.name;
	if (body.kind != null) patch.kind = body.kind;
	if (body.isDefault != null) patch.isDefault = body.isDefault;
	if (body.itemParams != null) {
		patch.itemParamsJson = JSON.stringify(body.itemParams);
	}
	if (body.displaySize != null) patch.displaySize = body.displaySize;
	if (body.displayMaterial != null) patch.displayMaterial = body.displayMaterial;

	await db
		.update(schema.parameterPresets)
		.set(patch)
		.where(eq(schema.parameterPresets.id, presetId));

	const presets = await listPresetsForTemplate(db, templateId);
	return c.json({ presets });
});

adminRoutes.delete("/templates/:id/presets/:presetId", async (c) => {
	const db = createDb(c.env.DB);
	const templateId = c.req.param("id");
	const presetId = c.req.param("presetId");
	await db
		.delete(schema.parameterPresets)
		.where(eq(schema.parameterPresets.id, presetId));
	const presets = await listPresetsForTemplate(db, templateId);
	return c.json({ presets });
});

adminRoutes.put("/templates/:id/relations", async (c) => {
	const db = createDb(c.env.DB);
	const templateId = c.req.param("id");
	const body = await c.req.json<{
		relations: {
			relatedTemplateId: string;
			materialType: MaterialType;
			sortOrder?: number;
			reason?: string;
		}[];
	}>();
	await db
		.delete(schema.templateRelations)
		.where(eq(schema.templateRelations.templateId, templateId));
	for (const [i, rel] of body.relations.entries()) {
		await db.insert(schema.templateRelations).values({
			id: newId("tr"),
			templateId,
			relatedTemplateId: rel.relatedTemplateId,
			materialType: rel.materialType,
			sortOrder: rel.sortOrder ?? i,
			reason: rel.reason ?? "",
		});
	}
	const relations = await listRelationsForTemplate(db, templateId);
	return c.json({ relations });
});

adminRoutes.post("/templates/:id/publish-check", async (c) => {
	const db = createDb(c.env.DB);
	const templateId = c.req.param("id");
	const template = await getAdminTemplate(db, templateId);
	if (!template) return c.json({ error: "template_not_found" }, 404);
	const presets = await listPresetsForTemplate(db, templateId);
	const relations = await listRelationsForTemplate(db, templateId);
	const result = runPublishCheck({ template, presets, relations });
	return c.json(result satisfies PublishCheckResult);
});

adminRoutes.post("/templates/:id/publish", async (c) => {
	const db = createDb(c.env.DB);
	const templateId = c.req.param("id");
	const body: { changelog?: string } = await c.req
		.json<{ changelog?: string }>()
		.catch(() => ({}));
	const row = await db.select().from(schema.productTemplates)
		.where(eq(schema.productTemplates.id, templateId)).get();
	if (!row) return c.json({ error: "template_not_found" }, 404);
	if (!row.activeVersionId) return c.json({ error: "no_active_version" }, 400);
	const template = rowToProductTemplate(row);
	const presets = await listPresetsForTemplate(db, templateId);
	const relations = await listRelationsForTemplate(db, templateId);
	const check = runPublishCheck({ template, presets, relations });
	if (!check.ok) {
		return c.json({ error: "publish_check_failed", ...check }, 400);
	}

	const now = new Date();
	const nextSpec = publishSampleAsset(template.sewingSpec);
	const [published] = await db
		.update(schema.productTemplates)
		.set({
			status: "published", updatedAt: now,
			...(nextSpec !== template.sewingSpec ? { sewingSpecJson: JSON.stringify(nextSpec) } : {}),
		})
		.where(and(
			eq(schema.productTemplates.id, templateId),
			eq(schema.productTemplates.status, row.status),
			eq(schema.productTemplates.updatedAt, row.updatedAt),
			eq(schema.productTemplates.sewingSpecJson, row.sewingSpecJson),
		))
		.returning({ id: schema.productTemplates.id });
	if (!published) return c.json({ error: "sample_draft_changed" }, 409);
	await db
		.update(schema.templateVersions)
		.set({
			status: "published",
			publishedAt: now,
			changelog: body.changelog ?? "发布",
		})
		.where(eq(schema.templateVersions.id, row.activeVersionId));
	await db
		.update(schema.templates)
		.set({ status: "published", updatedAt: now })
		.where(eq(schema.templates.id, templateId));

	invalidatePublishedCatalogCache();
	return c.json({
		ok: true,
		warnings: check.warnings,
		template: await getAdminTemplate(db, templateId),
	});
});

adminRoutes.post("/templates/:id/unpublish", async (c) => {
	const db = createDb(c.env.DB);
	const templateId = c.req.param("id");
	const now = new Date();
	await db
		.update(schema.productTemplates)
		.set({ status: "draft", updatedAt: now })
		.where(eq(schema.productTemplates.id, templateId));
	await db
		.update(schema.templates)
		.set({ status: "draft", updatedAt: now })
		.where(eq(schema.templates.id, templateId));
	invalidatePublishedCatalogCache();
	return c.json({ ok: true });
});

adminRoutes.post("/templates/:id/new-version", async (c) => {
	const db = createDb(c.env.DB);
	const templateId = c.req.param("id");
	const body = await c.req.json<{ changelog?: string }>();
	const row = await db
		.select()
		.from(schema.productTemplates)
		.where(eq(schema.productTemplates.id, templateId))
		.get();
	if (!row) return c.json({ error: "template_not_found" }, 404);

	const nextVersion = row.activeVersion + 1;
	const versionId = newId("tv");
	const presets = await listPresetsForTemplate(db, templateId, row.activeVersionId ?? undefined);

	await db.insert(schema.templateVersions).values({
		id: versionId,
		templateId,
		version: nextVersion,
		status: "draft",
		changelog: body.changelog ?? `v${nextVersion} 草稿`,
	});

	for (const p of presets) {
		await db.insert(schema.parameterPresets).values({
			id: newId("pp"),
			templateId,
			versionId,
			name: p.name,
			kind: p.kind,
			isDefault: p.isDefault,
			itemParamsJson: JSON.stringify(p.itemParams),
			displaySize: p.displaySize,
			displayMaterial: p.displayMaterial,
			sortOrder: p.sortOrder,
		});
	}

	await db
		.update(schema.productTemplates)
		.set({
			activeVersionId: versionId,
			activeVersion: nextVersion,
			status: "draft",
			updatedAt: new Date(),
		})
		.where(eq(schema.productTemplates.id, templateId));

	const template = rowToProductTemplate(
		(await db
			.select()
			.from(schema.productTemplates)
			.where(eq(schema.productTemplates.id, templateId))
			.get())!,
	);
	const version = await getActiveVersion(db, templateId);
	return c.json({ template, version });
});

adminRoutes.get("/schemas", async (c) => {
	const db = createDb(c.env.DB);
	const schemas = await listAllParameterSchemas(db);
	return c.json({ schemas });
});

adminRoutes.put("/schemas/:materialType", (c) =>
	c.json(
		{
			error: "use_product_types_api",
			message:
				"请通过 PATCH /api/admin/product-types/:materialType 更新产品类型定义",
		},
		400,
	),
);

adminRoutes.get("/product-types", async (c) => {
	const db = createDb(c.env.DB);
	const payload = await buildProductTypesApiPayload(db);
	return c.json(payload);
});

adminRoutes.post("/product-types", (c) =>
	c.json(
		{
			error: "product_create_in_code_only",
			message:
				"新增产品种类须在代码中定义（src/shared/product-types.ts），后台仅可编辑现有四类",
		},
		403,
	),
);

adminRoutes.patch("/product-types/:materialType", async (c) => {
	const db = createDb(c.env.DB);
	const parsed = validateProductTypePatch(
		c.req.param("materialType"),
		await c.req.json(),
	);
	if (!parsed.ok) {
		return c.json({ error: parsed.error }, 400);
	}
	try {
		const productType = await updateProductTypeDefinition(
			db,
			parsed.materialType,
			parsed.body,
		);
		const payload = await buildProductTypesApiPayload(db);
		const record = payload.productTypes.find((t) => t.id === productType.id);
		return c.json({ productType: record ?? productType });
	} catch (err) {
		if (err instanceof ProductTypeDefinitionsStorageError) {
			return c.json({ error: err.message }, 503);
		}
		throw err;
	}
});

adminRoutes.post(
	"/product-types/:materialType/preset-images",
	async (c) => {
		const materialType = c.req.param("materialType");
		if (
			!PRODUCT_TYPE_IDS.includes(materialType as import("../../shared/catalog").MaterialType)
		) {
			return c.json({ error: "product_type_not_allowed" }, 400);
		}
		const form = await c.req.formData();
		const paramKey = String(form.get("paramKey") ?? "").trim();
		const value = String(form.get("value") ?? "").trim();
		const file = form.get("file");
		if (!paramKey || !value) {
			return c.json({ error: "param_key_value_required" }, 400);
		}
		if (!(file instanceof File)) {
			return c.json({ error: "file_required" }, 400);
		}
		if (!file.type.startsWith("image/")) {
			return c.json({ error: "image_required" }, 400);
		}
		const db = createDb(c.env.DB);
		try {
			await uploadProductTypePresetParamImage(
				db,
				c.env,
				materialType as MaterialType,
				paramKey,
				value,
				file,
			);
			const payload = await buildProductTypesApiPayload(db);
			const record = payload.productTypes.find((t) => t.id === materialType);
			return c.json({ productType: record });
		} catch (err) {
			if (err instanceof ProductTypeDefinitionsStorageError) {
				return c.json({ error: err.message }, 503);
			}
			const msg = err instanceof Error ? err.message : "upload_failed";
			if (msg === "files_binding_missing") {
				return c.json({ error: msg }, 503);
			}
			if (msg === "param_image_not_allowed" || msg === "preset_value_not_allowed") {
				return c.json({ error: msg }, 400);
			}
			throw err;
		}
	},
);

adminRoutes.delete(
	"/product-types/:materialType/preset-images",
	async (c) => {
		const materialType = c.req.param("materialType");
		if (
			!PRODUCT_TYPE_IDS.includes(materialType as import("../../shared/catalog").MaterialType)
		) {
			return c.json({ error: "product_type_not_allowed" }, 400);
		}
		const body = await c.req.json<{ paramKey?: string; value?: string }>();
		const paramKey = body.paramKey?.trim();
		const value = body.value?.trim();
		if (!paramKey || !value) {
			return c.json({ error: "param_key_value_required" }, 400);
		}
		const db = createDb(c.env.DB);
		try {
			await deleteProductTypePresetParamImage(
				db,
				materialType as MaterialType,
				paramKey,
				value,
			);
			const payload = await buildProductTypesApiPayload(db);
			const record = payload.productTypes.find((t) => t.id === materialType);
			return c.json({ productType: record });
		} catch (err) {
			if (err instanceof ProductTypeDefinitionsStorageError) {
				return c.json({ error: err.message }, 503);
			}
			throw err;
		}
	},
);

adminRoutes.post(
	"/product-types/:materialType/reset-from-code",
	async (c) => {
		const db = createDb(c.env.DB);
		const materialType = c.req.param("materialType");
		if (
			!PRODUCT_TYPE_IDS.includes(materialType as import("../../shared/catalog").MaterialType)
		) {
			return c.json({ error: "product_type_not_allowed" }, 400);
		}
		try {
			const productType = await resetProductTypeToCode(
				db,
				materialType as MaterialType,
			);
			return c.json({ productType });
		} catch (err) {
			if (err instanceof ProductTypeDefinitionsStorageError) {
				return c.json({ error: err.message }, 503);
			}
			throw err;
		}
	},
);

adminRoutes.get("/retail-goods", async (c) => {
	const db = createDb(c.env.DB);
	await ensureCatalogReady(db);
	const goods = await listRetailGoods(db);
	return c.json({ goods });
});

adminRoutes.post("/retail-goods", async (c) => {
	const db = createDb(c.env.DB);
	const body = await c.req.json<import("../../shared/retail-goods").RetailGoodWritableBody>();
	if (!body.name?.trim()) return c.json({ error: "name_required" }, 400);
	await ensureCatalogReady(db);
	try {
		const good = await createRetailGood(db, body);
		return c.json({ good });
	} catch (err) {
		const msg = err instanceof Error ? err.message : "goods_create_failed";
		const status = msg === "slug_already_exists" ? 409 : 400;
		return c.json({ error: msg }, status);
	}
});

adminRoutes.patch("/retail-goods/:id", async (c) => {
	const db = createDb(c.env.DB);
	const id = c.req.param("id");
	const body = await c.req.json<import("../../shared/retail-goods").RetailGoodWritableBody>();
	await ensureCatalogReady(db);
	try {
		const good = await updateRetailGood(db, id, body);
		if (!good) return c.json({ error: "goods_not_found" }, 404);
		return c.json({ good });
	} catch (err) {
		const msg = err instanceof Error ? err.message : "goods_update_failed";
		const status = msg === "slug_already_exists" ? 409 : 400;
		return c.json({ error: msg }, status);
	}
});

adminRoutes.delete("/retail-goods/:id", async (c) => {
	const db = createDb(c.env.DB);
	const id = c.req.param("id");
	await ensureCatalogReady(db);
	const ok = await deleteRetailGood(db, id);
	if (!ok) return c.json({ error: "goods_not_found" }, 404);
	return c.json({ ok: true });
});

adminRoutes.post("/retail-goods/:id/image", async (c) => {
	const db = createDb(c.env.DB);
	const id = c.req.param("id");
	const form = await c.req.parseBody();
	const file = form.file;
	if (!(file instanceof File)) {
		return c.json({ error: "file_required" }, 400);
	}
	try {
		await ensureCatalogReady(db);
		const good = await uploadRetailGoodImage(db, c.env, id, file);
		return c.json({ good });
	} catch (err) {
		const msg = err instanceof Error ? err.message : "upload_failed";
		if (msg === "files_binding_missing") return c.json({ error: msg }, 503);
		if (msg === "goods_not_found") return c.json({ error: msg }, 404);
		if (msg === "image_required") return c.json({ error: msg }, 400);
		throw err;
	}
});

adminRoutes.get("/projects", async (c) => {
	const db = createDb(c.env.DB);
	await ensureCatalogReady(db);
	const limit = Math.min(100, Math.max(1, Number(c.req.query("limit") ?? "50") || 50));
	const projects = await listProjectEntries(db, { limit });
	return c.json({ projects });
});

adminRoutes.get("/retail-orders", async (c) => {
	const db = createDb(c.env.DB);
	await ensureCatalogReady(db);
	const limit = Number(c.req.query("limit") ?? "50") || 50;
	const orders = await listRetailOrders(db, limit);
	return c.json({ orders });
});

adminRoutes.patch("/retail-orders/:id", async (c) => {
	const db = createDb(c.env.DB);
	const id = c.req.param("id");
	const body = await c.req.json<{ status?: RetailOrderStatus }>();
	if (!body.status) return c.json({ error: "status_required" }, 400);
	await ensureCatalogReady(db);
	const order = await patchRetailOrderStatus(db, id, body.status);
	if (!order) return c.json({ error: "order_not_found" }, 404);
	return c.json({ order });
});

async function resolveSuiteMembers(
	db: ReturnType<typeof createDb>,
	memberTemplateIds: string[],
): Promise<{
	memberIds: string[];
	materials: MaterialType[];
	publishedCount: number;
}> {
	const uniqueIds = Array.from(
		new Set(memberTemplateIds.map((id) => id.trim()).filter(Boolean)),
	);
	if (uniqueIds.length === 0) {
		return { memberIds: [], materials: [], publishedCount: 0 };
	}
	const rows = await db
		.select({
			id: schema.productTemplates.id,
			materialType: schema.productTemplates.materialType,
			status: schema.productTemplates.status,
		})
		.from(schema.productTemplates)
		.where(inArray(schema.productTemplates.id, uniqueIds))
		.all();
	const roleOrder = (mt: MaterialType) => SUITE_ROLE_ORDER.indexOf(suiteRoleFor(mt));
	const ordered = rows
		.map((r) => ({
			id: r.id,
			materialType: migrateLegacyMaterialType(r.materialType),
			status: r.status,
		}))
		.sort((a, b) => roleOrder(a.materialType) - roleOrder(b.materialType));
	return {
		memberIds: ordered.map((r) => r.id),
		materials: ordered.map((r) => r.materialType),
		publishedCount: ordered.filter((r) => r.status === "published").length,
	};
}

function slugifySuiteName(name: string, id: string): string {
	const base = name
		.trim()
		.toLowerCase()
		.replace(/\s+/g, "-")
		.replace(/[^a-z0-9-]/g, "")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "")
		.slice(0, 48);
	return base || `suite-${id.replace(/^suite-/, "").slice(0, 12)}`;
}

adminRoutes.get("/suites", async (c) => {
	const db = createDb(c.env.DB);
	const suites = await listAdminSuites(db);
	return c.json({ suites });
});

adminRoutes.post("/suites", async (c) => {
	const db = createDb(c.env.DB);
	await ensureCatalogReady(db);
	const body = await c.req.json<{
		name?: string;
		slug?: string;
		styleTags?: StyleTag[];
		garmentTypes?: GarmentType[];
		preview?: StylePreview;
		memberTemplateIds?: string[];
		moq?: number;
		referencePriceLabel?: string;
		referencePriceCents?: number;
		status?: "draft" | "published";
	}>();
	const name = body.name?.trim() ?? "";
	if (!name) return c.json({ error: "name_required" }, 400);
	const id = newId("suite");
	const slug = body.slug?.trim() || slugifySuiteName(name, id);
	const resolved = await resolveSuiteMembers(
		db,
		Array.isArray(body.memberTemplateIds) ? body.memberTemplateIds : [],
	);
	const status = body.status === "published" ? "published" : "draft";
	if (status === "published" && resolved.publishedCount === 0) {
		return c.json({ error: "suite_needs_published_members" }, 400);
	}
	const now = new Date();
	try {
		await db.insert(schema.styleSuites).values({
			id,
			slug,
			name,
			styleTagsJson: JSON.stringify(body.styleTags ?? ["minimal"]),
			garmentTypesJson: JSON.stringify(body.garmentTypes ?? ["tee"]),
			previewJson: JSON.stringify(
				body.preview ?? { brandMark: name, subtitle: "", tone: "paper" },
			),
			materialsJson: JSON.stringify(resolved.materials),
			memberTemplateIdsJson: JSON.stringify(resolved.memberIds),
			moq: Math.max(1, body.moq ?? 50),
			referencePriceLabel: body.referencePriceLabel?.trim() || "套装参考价",
			referencePriceCents: Math.max(0, body.referencePriceCents ?? 0),
			status,
			createdAt: now,
			updatedAt: now,
		});
	} catch (err) {
		if (/UNIQUE constraint failed/i.test(String(err instanceof Error ? err.message : err))) {
			return c.json({ error: "slug_already_exists" }, 409);
		}
		throw err;
	}
	invalidatePublishedCatalogCache();
	const suites = await listAdminSuites(db);
	const suite = suites.find((s) => s.id === id);
	return c.json({ suite }, 201);
});

adminRoutes.patch("/suites/:id", async (c) => {
	const db = createDb(c.env.DB);
	await ensureCatalogReady(db);
	const id = c.req.param("id");
	const existing = await db
		.select()
		.from(schema.styleSuites)
		.where(eq(schema.styleSuites.id, id))
		.get();
	if (!existing) return c.json({ error: "suite_not_found" }, 404);
	const body = await c.req.json<{
		status?: "draft" | "published";
		name?: string;
		slug?: string;
		styleTags?: StyleTag[];
		garmentTypes?: GarmentType[];
		preview?: StylePreview;
		memberTemplateIds?: string[];
		moq?: number;
		referencePriceLabel?: string;
		referencePriceCents?: number;
	}>();
	const patch: Partial<typeof schema.styleSuites.$inferInsert> = {
		updatedAt: new Date(),
	};
	if (body.name != null) {
		const trimmed = body.name.trim();
		if (!trimmed) return c.json({ error: "name_required" }, 400);
		patch.name = trimmed;
	}
	if (body.slug != null) {
		const trimmed = body.slug.trim();
		if (trimmed) patch.slug = trimmed;
	}
	if (body.styleTags != null) patch.styleTagsJson = JSON.stringify(body.styleTags);
	if (body.garmentTypes != null) {
		patch.garmentTypesJson = JSON.stringify(body.garmentTypes);
	}
	if (body.preview != null) patch.previewJson = JSON.stringify(body.preview);
	let effectivePublishedCount: number | null = null;
	if (body.memberTemplateIds != null) {
		const resolved = await resolveSuiteMembers(db, body.memberTemplateIds);
		patch.memberTemplateIdsJson = JSON.stringify(resolved.memberIds);
		patch.materialsJson = JSON.stringify(resolved.materials);
		effectivePublishedCount = resolved.publishedCount;
	}
	if (body.moq != null) patch.moq = Math.max(1, body.moq);
	if (body.referencePriceLabel != null) {
		patch.referencePriceLabel = body.referencePriceLabel.trim() || "套装参考价";
	}
	if (body.referencePriceCents != null) {
		patch.referencePriceCents = Math.max(0, body.referencePriceCents);
	}
	const nextStatus = body.status ?? (existing.status === "published" ? "published" : "draft");
	if (nextStatus === "published") {
		if (effectivePublishedCount === null) {
			let currentIds: string[] = [];
			try {
				currentIds = JSON.parse(existing.memberTemplateIdsJson) as string[];
			} catch {
				currentIds = [];
			}
			effectivePublishedCount = (await resolveSuiteMembers(db, currentIds)).publishedCount;
		}
		if (effectivePublishedCount === 0) {
			return c.json({ error: "suite_needs_published_members" }, 400);
		}
	}
	if (body.status != null) patch.status = body.status;
	try {
		await db.update(schema.styleSuites).set(patch).where(eq(schema.styleSuites.id, id));
	} catch (err) {
		if (/UNIQUE constraint failed/i.test(String(err instanceof Error ? err.message : err))) {
			return c.json({ error: "slug_already_exists" }, 409);
		}
		throw err;
	}
	invalidatePublishedCatalogCache();
	const suites = await listAdminSuites(db);
	const suite = suites.find((s) => s.id === id);
	return c.json({ suite });
});

adminRoutes.delete("/suites/:id", async (c) => {
	const db = createDb(c.env.DB);
	await ensureCatalogReady(db);
	const id = c.req.param("id");
	const existing = await db
		.select()
		.from(schema.styleSuites)
		.where(eq(schema.styleSuites.id, id))
		.get();
	if (!existing) return c.json({ error: "suite_not_found" }, 404);
	if (existing.status === "published") {
		return c.json({ error: "cannot_delete_published" }, 400);
	}
	await db.delete(schema.styleSuites).where(eq(schema.styleSuites.id, id));
	invalidatePublishedCatalogCache();
	return c.json({ ok: true });
});

/** Dev bootstrap: re-import mock seed if catalog empty (idempotent). */
adminRoutes.post("/seed-bootstrap", async (c) => {
	const db = createDb(c.env.DB);
	await ensureCatalogReady(db);
	invalidatePublishedCatalogCache();
	return c.json({ ok: true });
});