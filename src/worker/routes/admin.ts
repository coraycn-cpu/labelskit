import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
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
	DEFAULT_MAIN_LABEL_TAXONOMY,
	INSTALL_PLACEMENT_LABELS,
} from "../../shared/woven-taxonomy";
import type {
	ParameterPresetRecord,
	PublishCheckResult,
} from "../../shared/template-admin";
import { runPublishCheck } from "../catalog/publish-check";
import {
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
import { createDb, schema } from "../db";
import {
	adminAuthRequired,
	adminTokenConfigured,
	requireAdminToken,
} from "../middleware/admin-auth";

export const adminRoutes = new Hono<{ Bindings: Env }>();

function defaultFoldForType(materialType: MaterialType): string {
	const spec = defaultTemplateSewingSpec(materialType);
	return defaultFoldLabelForTaxonomy(
		resolveWovenTaxonomyFromSpec(materialType, spec),
	);
}

function finalizeSewingSpecForWrite(
	materialType: MaterialType,
	spec: import("../../shared/sewing-spec").TemplateSewingSpecValues,
): import("../../shared/sewing-spec").TemplateSewingSpecValues {
	const normalized = normalizeTemplateSewingSpec(materialType, spec);
	const taxonomy = resolveWovenTaxonomyFromSpec(materialType, normalized);
	return {
		...normalized,
		...taxonomy,
	};
}

adminRoutes.get("/auth-status", (c) =>
	c.json({
		required: adminAuthRequired(c),
		configured: adminTokenConfigured(c.env),
		env: c.env.APP_ENV,
	}),
);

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
		return c.json({ material }, 201);
	} catch (err) {
		const msg = err instanceof Error ? err.message : "material_create_failed";
		return c.json({ error: msg }, 400);
	}
});

adminRoutes.patch("/materials/:id", async (c) => {
	const db = createDb(c.env.DB);
	const body = await c.req.json<MaterialWritableBody>();
	try {
		const material = await updateMaterial(db, c.req.param("id"), body);
		return c.json({ material });
	} catch (err) {
		const msg = err instanceof Error ? err.message : "material_update_failed";
		const status = msg === "material_not_found" ? 404 : 400;
		return c.json({ error: msg }, status);
	}
});

adminRoutes.delete("/materials/:id", async (c) => {
	const db = createDb(c.env.DB);
	await deleteMaterial(db, c.req.param("id"));
	return c.json({ ok: true });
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
		body.sewingSpec ?? {
			...defaultTemplateSewingSpec(baseMt),
			...DEFAULT_MAIN_LABEL_TAXONOMY,
		},
	);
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
			foldMethod: body.defaultFold ?? defaultFoldForType(body.materialType),
			sewPlacement:
				body.defaultSewPlacement ?? sewingSpec.sewPlacement ?? "",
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
		materialType: body.materialType,
		status: "draft",
		defaultParamsJson: "{}",
	});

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
		if (
			(!mergedSpec.sizePresets || mergedSpec.sizePresets.length === 0) &&
			mergedSpec.finishedWidthMm &&
			mergedSpec.finishedHeightMm
		) {
			mergedSpec.sizePresets = [
				{
					label: `${mergedSpec.finishedWidthMm}×${mergedSpec.finishedHeightMm}`,
					widthMm: mergedSpec.finishedWidthMm,
					heightMm: mergedSpec.finishedHeightMm,
				},
			];
		}
		patch.sewingSpecJson = JSON.stringify(mergedSpec);
		patch.materialType = syncMaterialTypeFromTaxonomy(
			resolveWovenTaxonomyFromSpec(mt, mergedSpec),
		);
		const taxonomy = resolveWovenTaxonomyFromSpec(mt, mergedSpec);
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

	await db
		.update(schema.productTemplates)
		.set(patch)
		.where(eq(schema.productTemplates.id, templateId));

	const template = await getAdminTemplate(db, templateId);
	if (template) {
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
		throw err;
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
	const template = await getAdminTemplate(db, templateId);
	if (!template) return c.json({ error: "template_not_found" }, 404);
	const presets = await listPresetsForTemplate(db, templateId);
	const relations = await listRelationsForTemplate(db, templateId);
	const check = runPublishCheck({ template, presets, relations });
	if (!check.ok) {
		return c.json({ error: "publish_check_failed", ...check }, 400);
	}

	const row = await db
		.select()
		.from(schema.productTemplates)
		.where(eq(schema.productTemplates.id, templateId))
		.get();
	if (!row?.activeVersionId) return c.json({ error: "no_active_version" }, 400);

	const now = new Date();
	await db
		.update(schema.productTemplates)
		.set({ status: "published", updatedAt: now })
		.where(eq(schema.productTemplates.id, templateId));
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
	const good = await createRetailGood(db, body);
	return c.json({ good });
});

adminRoutes.patch("/retail-goods/:id", async (c) => {
	const db = createDb(c.env.DB);
	const id = c.req.param("id");
	const body = await c.req.json<import("../../shared/retail-goods").RetailGoodWritableBody>();
	await ensureCatalogReady(db);
	const good = await updateRetailGood(db, id, body);
	if (!good) return c.json({ error: "goods_not_found" }, 404);
	return c.json({ good });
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

adminRoutes.get("/suites", async (c) => {
	const db = createDb(c.env.DB);
	const suites = await listAdminSuites(db);
	return c.json({ suites });
});

adminRoutes.patch("/suites/:id", async (c) => {
	const db = createDb(c.env.DB);
	const id = c.req.param("id");
	const body = await c.req.json<{
		status?: "draft" | "published";
		name?: string;
		moq?: number;
		referencePriceCents?: number;
	}>();
	const patch: Partial<typeof schema.styleSuites.$inferInsert> = {
		updatedAt: new Date(),
	};
	if (body.status != null) patch.status = body.status;
	if (body.name != null) patch.name = body.name;
	if (body.moq != null) patch.moq = body.moq;
	if (body.referencePriceCents != null) {
		patch.referencePriceCents = body.referencePriceCents;
	}
	await db.update(schema.styleSuites).set(patch).where(eq(schema.styleSuites.id, id));
	invalidatePublishedCatalogCache();
	const suites = await listAdminSuites(db);
	const suite = suites.find((s) => s.id === id);
	return c.json({ suite });
});

/** Dev bootstrap: re-import mock seed if catalog empty (idempotent). */
adminRoutes.post("/seed-bootstrap", async (c) => {
	const db = createDb(c.env.DB);
	await ensureCatalogReady(db);
	invalidatePublishedCatalogCache();
	return c.json({ ok: true });
});