import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import type {
	AddProjectItemBody,
	AddProjectItemResponse,
	ConfirmUploadBody,
	CopyProjectBody,
	CreateProjectFromCustomBody,
	CreateProjectFromDetailBody,
	CreateProjectFromSelectionBody,
	CreateProjectFromSuiteBody,
	CreateProjectFromUploadBody,
	CreateProjectResponse,
	DesignItemParams,
	DesignProjectContext,
	ProjectBundleResponse,
	ProjectListEntry,
	ProjectListResponse,
	RegisterUploadBody,
	SubmitProjectBody,
	SubmitProjectResponse,
	UpdateDesignItemContentBody,
	UpdateDesignItemParamsBody,
} from "../../shared/design";
import {
	buildCustomItemParams,
	buildCustomProjectContext,
	customItemDisplayName,
	usesCustomItemDefaults,
} from "../../shared/custom-defaults";
import { DEFAULT_PARAM_CONFIRMATIONS } from "../../shared/param-confirm";
import { buildProjectQuotePayload } from "../../shared/quote";
import { buildDesignExportPackage, buildWorkOrderBundle } from "../../shared/work-order";
import { FACTORY_ARTWORK_WARNINGS_HEADER, factoryArtworkFilename } from "../../shared/factory-artwork-contract";
import { buildFactoryArtwork } from "../../shared/factory-artwork";
import { itemCareIssues } from "../../shared/care-validation";
import { itemNeedsWashLabelComposition } from "../../shared/item-definition";
import { factoryArtworkImageReader } from "./factory-artwork-images";
import type { SampleReference } from "../../shared/sample-analysis";
import {
	contentFromProjectBrand,
	templateItemContent,
	applyItemContentSnapshot,
	mergeItemContent,
	type ItemContent,
} from "../../shared/item-content";
import {
	isCareLabelType,
	isProductTypeId,
	type MaterialType,
	type StyleCard,
	type SuiteCard,
} from "../../shared/catalog";
import {
	materialTypesForRole,
	SUITE_ROLE_ORDER,
	suiteRoleFor,
	type SuiteRole,
} from "../../shared/suite-roles";
import type { ProductTypeSpec } from "../../shared/product-types";
import { applyItemParamPatch } from "../../shared/item-params";
import {
	applyRecognitionToContent,
	createUploadSource,
} from "../../shared/upload-source";
import {
	buildPublishedStyleDetail,
	ensureCatalogReady,
	getStyleByIdOrSlug,
	getSuiteByIdOrSlug,
	getSuiteMemberStyles,
	loadTemplateSampleReference,
	rowToStyleCard,
} from "../catalog/store";
import { getResolvedProductTypeSpec } from "../catalog/product-types-store";
import { upsertParamImage } from "../../shared/param-images";
import { createDb, schema } from "../db";

function sanitizeUploadFileName(name: string): string {
	return name.replace(/[^\w.\-()+\u4e00-\u9fff]/g, "_").slice(0, 120);
}

async function putDesignFile(
	env: Env,
	key: string,
	body: ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob | null,
	contentType: string,
): Promise<boolean> {
	if (!env.FILES || body === null) return false;
	await env.FILES.put(key, body, {
		httpMetadata: { contentType },
	});
	return true;
}

export const projectRoutes = new Hono<{ Bindings: Env }>();

async function productSpecsForItems(
	db: ReturnType<typeof createDb>,
	materialTypes: MaterialType[],
): Promise<Partial<Record<MaterialType, ProductTypeSpec>>> {
	const out: Partial<Record<MaterialType, ProductTypeSpec>> = {};
	for (const mt of materialTypes) {
		if (out[mt]) continue;
		out[mt] = await getResolvedProductTypeSpec(db, mt);
	}
	return out;
}

function mergeProjectContext(
	base: DesignProjectContext,
	patch?: Partial<DesignProjectContext>,
): DesignProjectContext {
	return { ...base, ...patch };
}

function mergeItemParams(
	base: DesignItemParams,
	patch?: Partial<DesignItemParams>,
): DesignItemParams {
	return applyItemParamPatch(base, patch ?? {});
}

function parseItemContent(
	row: { contentJson: string | null },
	context: DesignProjectContext,
): ItemContent {
	const base = contentFromProjectBrand(
		context.brandName,
		context.targetLanguages,
	);
	if (!row.contentJson) return base;
	try {
		const stored = JSON.parse(row.contentJson) as Partial<ItemContent> & { _workbenchWriteId?: string };
		delete stored._workbenchWriteId;
		// Read the trusted stored company snapshot; customer PATCH still cannot replace it.
		return mergeItemContent(
			{ ...base, companyPresetContent: stored.companyPresetContent },
			stored,
		);
	} catch {
		return base;
	}
}

async function itemSaveVersion(value: string | null): Promise<string> {
	const bytes = new TextEncoder().encode(value ?? "");
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function mutateItemField(
	db: ReturnType<typeof createDb>,
	projectId: string,
	itemId: string,
	field: "contentJson" | "paramsJson",
	update: (row: typeof schema.designItems.$inferSelect) => object | null,
	expectedVersion?: string,
): Promise<
	| { status: "saved"; version: string }
	| { status: "conflict"; version: string }
	| { status: "missing" }
	| { status: "invalid" }
> {
	const scope = and(eq(schema.designItems.id, itemId), eq(schema.designItems.projectId, projectId));
	for (let attempt = 0; attempt < 4; attempt += 1) {
		const row = await db.select().from(schema.designItems).where(scope).get();
		if (!row) return { status: "missing" };
		const previous = row[field];
		const version = await itemSaveVersion(previous);
		if (expectedVersion !== undefined && expectedVersion !== version) {
			return { status: "conflict", version };
		}
		const value = update(row);
		if (!value) return { status: "invalid" };
		const next = JSON.stringify({ ...value, _workbenchWriteId: crypto.randomUUID() });
		const result = await db.update(schema.designItems)
			.set({ [field]: next, updatedAt: new Date() })
			.where(and(scope, sql`${schema.designItems[field]} IS ${previous}`));
		if (result.meta.changes) return { status: "saved", version: await itemSaveVersion(next) };
	}
	const current = await db.select().from(schema.designItems).where(scope).get();
	return current
		? { status: "conflict", version: await itemSaveVersion(current[field]) }
		: { status: "missing" };
}

function parseItemParams(raw: string): DesignItemParams {
	const stored = JSON.parse(raw) as DesignItemParams & { _workbenchWriteId?: string };
	delete stored._workbenchWriteId;
	return stored;
}

async function loadProjectSnapshot(
	db: ReturnType<typeof createDb>,
	projectId: string,
) {
	const projectRow = await db
		.select()
		.from(schema.projects)
		.where(eq(schema.projects.id, projectId))
		.get();

	if (!projectRow) return null;

	const items = await db
		.select()
		.from(schema.designItems)
		.where(eq(schema.designItems.projectId, projectId));

	let context: DesignProjectContext;
	try {
		context = JSON.parse(projectRow.contextJson) as DesignProjectContext;
	} catch {
		context = {
			brandName: "",
			styleCode: "",
			garmentTypes: [],
			targetLanguages: [],
			salesMarket: "",
			sourceStyleId: "",
			sourceStyleName: "",
			sourceStyleSlug: "",
		};
	}

	const bundle: ProjectBundleResponse = {
		project: {
			id: projectRow.id,
			name: projectRow.name,
			status: projectRow.status,
			context,
			createdAt: new Date(projectRow.createdAt).toISOString(),
		},
		items: await Promise.all(items
			.sort((a, b) => a.sortOrder - b.sortOrder)
			.map(async (row) => ({
				id: row.id,
				projectId: row.projectId,
				templateId: row.templateId,
				source: row.source,
				materialType: row.materialType as DesignItemParams["materialType"],
				name: row.name,
				params: parseItemParams(row.paramsJson),
				content: parseItemContent(row, context),
				saveVersions: {
					content: await itemSaveVersion(row.contentJson),
					params: await itemSaveVersion(row.paramsJson),
				},
				status: row.status,
				sortOrder: row.sortOrder,
			}))),
	};
	return { bundle, rows: items };
}

async function loadProjectBundle(
	db: ReturnType<typeof createDb>,
	projectId: string,
): Promise<ProjectBundleResponse | null> {
	return (await loadProjectSnapshot(db, projectId))?.bundle ?? null;
}

async function insertProjectRow(
	db: ReturnType<typeof createDb>,
	input: {
		name: string;
		context: DesignProjectContext;
		item: {
			source: string;
			materialType: DesignItemParams["materialType"];
			name: string;
			params: DesignItemParams;
			content: ItemContent;
		};
	},
): Promise<CreateProjectResponse> {
	const projectId = crypto.randomUUID();
	const itemId = crypto.randomUUID();
	const now = Date.now();

	await db.insert(schema.projects).values({
		id: projectId,
		name: input.name,
		contextJson: JSON.stringify(input.context),
		status: "draft",
		createdAt: new Date(now),
		updatedAt: new Date(now),
	});

	await db.insert(schema.designItems).values({
		id: itemId,
		projectId,
		templateId: null,
		source: input.item.source,
		materialType: input.item.materialType,
		name: input.item.name,
		paramsJson: JSON.stringify(input.item.params),
		contentJson: JSON.stringify(input.item.content),
		status: "draft",
		sortOrder: 0,
		createdAt: new Date(now),
		updatedAt: new Date(now),
	});

	const createdAt = new Date(now).toISOString();
	return {
		project: {
			id: projectId,
			name: input.name,
			status: "draft",
			context: input.context,
			createdAt,
		},
		firstItem: {
			id: itemId,
			projectId,
			templateId: null,
			source: input.item.source,
			materialType: input.item.materialType,
			name: input.item.name,
			params: input.item.params,
			content: input.item.content,
			status: "draft",
			sortOrder: 0,
		},
	};
}

export async function listProjectEntries(
	db: ReturnType<typeof createDb>,
	opts: { ids?: string[]; limit?: number },
): Promise<ProjectListEntry[]> {
	const limit = Math.min(100, Math.max(1, opts.limit ?? 50));
	const ids = opts.ids
		? Array.from(new Set(opts.ids.map((id) => id.trim()).filter(Boolean))).slice(
				0,
				50,
			)
		: undefined;
	if (ids && ids.length === 0) return [];
	const rows = ids
		? await db
				.select()
				.from(schema.projects)
				.where(inArray(schema.projects.id, ids))
				.orderBy(desc(schema.projects.updatedAt))
		: await db
				.select()
				.from(schema.projects)
				.orderBy(desc(schema.projects.updatedAt))
				.limit(limit);

	return Promise.all(
		rows.map(async (row) => {
			const items = await db
				.select({ id: schema.designItems.id })
				.from(schema.designItems)
				.where(eq(schema.designItems.projectId, row.id));
			let ctx: Partial<DesignProjectContext> = {};
			try {
				ctx = JSON.parse(row.contextJson) as Partial<DesignProjectContext>;
			} catch {
				ctx = {};
			}
			return {
				id: row.id,
				name: row.name,
				status: row.status,
				entryOrigin: ctx.entryOrigin,
				brandName: ctx.brandName?.trim() || undefined,
				styleCode: ctx.styleCode?.trim() || undefined,
				orderMode:
					ctx.orderMode === "bulk_direct" || ctx.orderMode === "sample_first"
						? ctx.orderMode
						: undefined,
				customerNote: ctx.customerNote?.trim() || undefined,
				contactName: ctx.contactName?.trim() || undefined,
				contactInfo: ctx.contactInfo?.trim() || undefined,
				itemCount: items.length,
				createdAt: new Date(row.createdAt).toISOString(),
				updatedAt: new Date(row.updatedAt).toISOString(),
			};
		}),
	);
}

projectRoutes.get("/", async (c) => {
	const rawIds = c.req.query("ids") ?? "";
	const ids = Array.from(
		new Set(
			rawIds
				.split(",")
				.map((s) => s.trim())
				.filter(Boolean),
		),
	).slice(0, 50);
	if (ids.length === 0) {
		const empty: ProjectListResponse = { projects: [] };
		return c.json(empty);
	}
	const db = createDb(c.env.DB);
	const projects = await listProjectEntries(db, { ids });
	const response: ProjectListResponse = { projects };
	return c.json(response);
});

projectRoutes.post("/from-custom", async (c) => {
	const body = (await c.req.json()) as CreateProjectFromCustomBody;
	const context = buildCustomProjectContext({
		...body.projectContext,
		entryOrigin: "custom",
	});
	const params = buildCustomItemParams(body.materialType, body.itemParams);
	const label = customItemDisplayName(body.materialType);
	const content = contentFromProjectBrand(
		context.brandName,
		context.targetLanguages,
	);
	if (isCareLabelType(body.materialType)) content.composition = "";

	const response = await insertProjectRow(createDb(c.env.DB), {
		name: `${label} · 设计项目`,
		context,
		item: {
			source: "custom",
			materialType: body.materialType,
			name: label,
			params,
			content,
		},
	});

	return c.json(response, 201);
});

projectRoutes.post("/from-upload", async (c) => {
	const body = (await c.req.json()) as CreateProjectFromUploadBody;
	const context = buildCustomProjectContext({
		...body.projectContext,
		entryOrigin: "upload",
		sourceStyleName: "上传识别",
		sourceStyleSlug: "upload",
	});
	const upload = createUploadSource({
		fileName: body.fileName,
		mimeType: body.mimeType,
		kind: body.kind,
		materialType: body.materialType,
	});
	const params = buildCustomItemParams(body.materialType, {
		finishedWidthMm: upload.recognition.suggestedWidthMm,
		finishedHeightMm: upload.recognition.suggestedHeightMm,
	});
	const label = customItemDisplayName(body.materialType);
	let content = contentFromProjectBrand(
		context.brandName,
		context.targetLanguages,
	);
	content = applyRecognitionToContent(content, upload);

	const response = await insertProjectRow(createDb(c.env.DB), {
		name: `上传 · ${body.fileName}`,
		context,
		item: {
			source: "upload",
			materialType: body.materialType,
			name: label,
			params,
			content,
		},
	});

	return c.json(response, 201);
});

projectRoutes.post("/from-detail", async (c) => {
	const body = (await c.req.json()) as CreateProjectFromDetailBody;
	const db = createDb(c.env.DB);
	const style = await getStyleByIdOrSlug(db, body.sourceStyleId);
	if (!style) {
		return c.json({ error: "style_not_found" }, 404);
	}

	const detail = await buildPublishedStyleDetail(db, style);
	const context = mergeProjectContext(
		{ ...detail.projectDefaults, entryOrigin: "template" },
		body.projectContext,
	);
	const params = mergeItemParams(detail.itemDefaults, body.itemParams);

	const projectId = crypto.randomUUID();
	const itemId = crypto.randomUUID();
	const now = Date.now();

	await db.insert(schema.projects).values({
		id: projectId,
		name: `${style.name} · 设计项目`,
		contextJson: JSON.stringify(context),
		status: "draft",
		createdAt: new Date(now),
		updatedAt: new Date(now),
	});

	const initialContent = templateItemContent(
		style.materialType,
		context.brandName,
		context.targetLanguages,
		await loadTemplateSampleReference(db, style.id),
		style.preview.tone,
	);

	await db.insert(schema.designItems).values({
		id: itemId,
		projectId,
		templateId: null,
		source: "template",
		materialType: style.materialType,
		name: style.name,
		paramsJson: JSON.stringify(params),
		contentJson: JSON.stringify(initialContent),
		status: "draft",
		sortOrder: 0,
		createdAt: new Date(now),
		updatedAt: new Date(now),
	});

	const response: CreateProjectResponse = {
		project: {
			id: projectId,
			name: `${style.name} · 设计项目`,
			status: "draft",
			context,
			createdAt: new Date(now).toISOString(),
		},
		firstItem: {
			id: itemId,
			projectId,
			templateId: null,
			source: "template",
			materialType: style.materialType,
			name: style.name,
			params,
			content: initialContent,
			status: "draft",
			sortOrder: 0,
		},
	};

	return c.json(response, 201);
});

projectRoutes.post("/from-suite", async (c) => {
	const body = (await c.req.json()) as CreateProjectFromSuiteBody;
	const db = createDb(c.env.DB);
	const suite = await getSuiteByIdOrSlug(db, body.suiteId);
	if (!suite) {
		return c.json({ error: "suite_not_found" }, 404);
	}

	const [primary, ...companions] = await getSuiteMemberStyles(db, body.suiteId);
	if (!primary) {
		return c.json({ error: "suite_has_no_members" }, 400);
	}

	const response = await createTemplateProject(db, primary, companions, {
		suite,
		projectContext: body.projectContext,
		itemParams: body.itemParams,
	});
	return c.json(response, 201);
});

projectRoutes.post("/from-selection", async (c) => {
	const body = (await c.req.json().catch(() => null)) as
		| CreateProjectFromSelectionBody
		| null;
	if (
		!Array.isArray(body?.items) ||
		body.items.length !== SUITE_ROLE_ORDER.length ||
		body.items.some(
			(item) => typeof item?.styleId !== "string" || !item.styleId.trim(),
		)
	) {
		return c.json({ error: "invalid_style_selection" }, 400);
	}

	const styleIds = body.items.map((item) => item.styleId);
	if (new Set(styleIds).size !== styleIds.length) {
		return c.json({ error: "invalid_style_selection" }, 400);
	}

	const db = createDb(c.env.DB);
	await ensureCatalogReady(db);
	const styles = await db
		.select()
		.from(schema.productTemplates)
		.where(and(
			inArray(schema.productTemplates.id, styleIds),
			eq(schema.productTemplates.status, "published"),
		));
	if (styles.length !== styleIds.length) {
		return c.json({ error: "style_not_found" }, 404);
	}
	if (styles.some((style) => !isProductTypeId(style.materialType))) {
		return c.json({ error: "invalid_style_selection_roles" }, 400);
	}

	const byRole = new Map(
		styles.map((row) => {
			const style = rowToStyleCard(row);
			return [suiteRoleFor(style.materialType), style] as const;
		}),
	);
	const primary = byRole.get("main");
	const size = byRole.get("size");
	const care = byRole.get("care");
	if (!primary || !size || !care) {
		return c.json({ error: "invalid_style_selection_roles" }, 400);
	}

	const response = await createTemplateProject(db, primary, [size, care]);
	return c.json(response, 201);
});

async function createTemplateProject(
	db: ReturnType<typeof createDb>,
	primary: StyleCard,
	companions: StyleCard[],
	options?: {
		suite: SuiteCard;
		projectContext?: Partial<DesignProjectContext>;
		itemParams?: Partial<DesignItemParams>;
	},
): Promise<CreateProjectResponse> {
	const primaryDetail = await buildPublishedStyleDetail(db, primary);
	const suite = options?.suite;
	const context = mergeProjectContext(
		{
			...primaryDetail.projectDefaults,
			entryOrigin: "suite",
			...(suite && { sourceSuiteId: suite.id, sourceSuiteName: suite.name }),
		},
		options?.projectContext,
	);
	const name = `${suite?.name ?? `${primary.name} · 三件套`} · 设计项目`;
	const projectId = crypto.randomUUID();
	const now = new Date();
	const sharedQuantity =
		options?.itemParams?.quantity ??
		primaryDetail.itemDefaults.quantity ??
		suite?.moq ??
		primary.moq;

	const makeItem = async (
		style: StyleCard,
		itemDefaults: DesignItemParams,
		sortOrder: number,
	): Promise<CreateProjectResponse["firstItem"]> => ({
		id: crypto.randomUUID(),
		projectId,
		templateId: style.id,
		source: "template",
		materialType: style.materialType,
		name: style.name,
		params: mergeItemParams(itemDefaults, {
			...options?.itemParams,
			quantity: sharedQuantity,
		}),
		content: templateItemContent(
			style.materialType,
			context.brandName,
			context.targetLanguages,
			await loadTemplateSampleReference(db, style.id),
			style.preview.tone,
		),
		status: "draft",
		sortOrder,
	});
	const firstItem = await makeItem(primary, primaryDetail.itemDefaults, 0);
	const otherItems = await Promise.all(
		companions.map(async (style, index) => {
			const detail = await buildPublishedStyleDetail(db, style);
			return makeItem(style, detail.itemDefaults, index + 1);
		}),
	);

	// D1 不支持跨调用的交互式事务；同一个 batch 整体提交或回滚。
	await db.batch([
		db.insert(schema.projects).values({
			id: projectId,
			name,
			contextJson: JSON.stringify(context),
			status: "draft",
			createdAt: now,
			updatedAt: now,
		}),
		...[firstItem, ...otherItems].map(({ params, content, ...item }) =>
			db.insert(schema.designItems).values({
				...item,
				paramsJson: JSON.stringify(params),
				contentJson: JSON.stringify(content),
				createdAt: now,
				updatedAt: now,
			}),
		),
	]);

	return {
		project: {
			id: projectId,
			name,
			status: "draft",
			context,
			createdAt: now.toISOString(),
		},
		firstItem,
	};
}

const legacyMaterialTypesForRole: Record<SuiteRole, string[]> = {
	main: ["main_label", "hangtag"],
	size: ["size_label"],
	care: ["care_label"],
};

async function findPublishedStyleForItem(
	db: ReturnType<typeof createDb>,
	materialType: MaterialType,
	sourceStyleId: string,
	styleId: string | undefined,
): Promise<StyleCard | undefined> {
	const templates = schema.productTemplates;
	if (styleId !== undefined) {
		await ensureCatalogReady(db);
		const selected = await db
			.select()
			.from(templates)
			.where(and(eq(templates.id, styleId), eq(templates.status, "published")))
			.get();
		return selected && rowToStyleCard(selected);
	}

	const relations = schema.templateRelations;
	const publishedType = and(
		eq(templates.materialType, materialType),
		eq(templates.status, "published"),
	);
	const related = await db
		.select({ template: templates })
		.from(relations)
		.innerJoin(templates, eq(relations.relatedTemplateId, templates.id))
		.where(and(
			eq(relations.templateId, sourceStyleId),
			eq(relations.materialType, materialType),
			publishedType,
		))
		.orderBy(asc(relations.sortOrder))
		.limit(1)
		.get();
	if (related) return rowToStyleCard(related.template);

	const fallback = await db
		.select()
		.from(templates)
		.where(publishedType)
		.limit(1)
		.get();
	return fallback && rowToStyleCard(fallback);
}

projectRoutes.post("/:projectId/items", async (c) => {
	const projectId = c.req.param("projectId");
	const body = (await c.req.json().catch(() => null)) as AddProjectItemBody | null;
	if (typeof body?.materialType !== "string" || !isProductTypeId(body.materialType)) {
		return c.json({ error: "invalid_material_type" }, 400);
	}
	const { materialType, styleId } = body;
	if (styleId !== undefined && (typeof styleId !== "string" || !styleId.trim())) {
		return c.json({ error: "invalid_style_id" }, 400);
	}
	const db = createDb(c.env.DB);

	const bundle = await loadProjectBundle(db, projectId);
	if (!bundle) {
		return c.json({ error: "project_not_found" }, 404);
	}

	const role = suiteRoleFor(materialType);
	const occupiedTypes = [
		...materialTypesForRole(role),
		...legacyMaterialTypesForRole[role],
	];
	if (bundle.items.some((item) => occupiedTypes.includes(item.materialType))) {
		return c.json({ error: "material_type_already_in_project" }, 409);
	}

	const { context } = bundle.project;
	const quantity = bundle.items[0]?.params.quantity;
	const quantityPatch = quantity === undefined ? undefined : { quantity };
	let params: DesignItemParams;
	let itemName: string;
	let itemSource = "template";
	let templateId: string | null = null;
	let templateSampleReference: SampleReference | undefined;
	let templatePreviewTone: StyleCard["preview"]["tone"] | undefined;

	if (styleId === undefined && usesCustomItemDefaults(context)) {
		params = buildCustomItemParams(materialType, quantityPatch);
		itemName = customItemDisplayName(materialType);
		itemSource = context.entryOrigin === "upload" ? "upload" : "custom";
	} else {
		const style = await findPublishedStyleForItem(
			db,
			materialType,
			context.sourceStyleId,
			styleId,
		);
		if (!style) {
			const error = styleId === undefined ? "companion_style_not_found" : "style_not_found";
			return c.json({ error }, 404);
		}
		if (style.materialType !== materialType) {
			return c.json({ error: "style_material_type_mismatch" }, 400);
		}

		const detail = await buildPublishedStyleDetail(db, style);
		params = mergeItemParams(detail.itemDefaults, quantityPatch);
		itemName = style.name;
		// 兼容旧的快速添加行；显式选择的样式另在行级保存模板 ID。
		if (styleId !== undefined) templateId = style.id;
		templateSampleReference = await loadTemplateSampleReference(db, style.id);
		templatePreviewTone = style.preview.tone;
	}

	const itemId = crypto.randomUUID();
	const now = Date.now();
	const itemContent = templateItemContent(
		materialType,
		context.brandName,
		context.targetLanguages,
		templateSampleReference,
		templatePreviewTone,
	);

	// 判重、计算顺序和插入合成一条写入，避免并发请求占用同一个角色或顺序。
	const result = await db.run(sql`
		INSERT INTO design_items (
			id, project_id, template_id, source, material_type, name,
			params_json, content_json, status, sort_order, created_at, updated_at
		)
		SELECT ${itemId}, ${projectId}, ${templateId}, ${itemSource}, ${materialType},
			${itemName}, ${JSON.stringify(params)}, ${JSON.stringify(itemContent)}, 'draft',
			(SELECT COALESCE(MAX(sort_order), -1) + 1 FROM design_items WHERE project_id = ${projectId}),
			${now}, ${now}
		WHERE NOT EXISTS (
			SELECT 1 FROM design_items
			WHERE project_id = ${projectId} AND ${inArray(schema.designItems.materialType, occupiedTypes)}
		)
	`);
	if (result.meta.changes === 0) {
		return c.json({ error: "material_type_already_in_project" }, 409);
	}

	const updated = await loadProjectBundle(db, projectId);
	if (!updated) return c.json({ error: "project_not_found" }, 404);
	const response: AddProjectItemResponse = { ...updated, addedItemId: itemId };
	return c.json(response, 201);
});

projectRoutes.delete("/:projectId/items/:itemId", async (c) => {
	const projectId = c.req.param("projectId");
	const itemId = c.req.param("itemId");
	const db = createDb(c.env.DB);
	const bundle = await loadProjectBundle(db, projectId);
	if (!bundle) {
		return c.json({ error: "project_not_found" }, 404);
	}
	if (!bundle.items.some((item) => item.id === itemId)) {
		return c.json({ error: "item_not_found" }, 404);
	}
	if (bundle.items.length <= 1) {
		return c.json({ error: "cannot_remove_last_item" }, 400);
	}
	await db.batch([
		db
			.delete(schema.designItems)
			.where(
				and(
					eq(schema.designItems.id, itemId),
					eq(schema.designItems.projectId, projectId),
				),
			),
		db
			.update(schema.projects)
			.set({ updatedAt: new Date() })
			.where(eq(schema.projects.id, projectId)),
	]);
	const updated = await loadProjectBundle(db, projectId);
	if (!updated) return c.json({ error: "project_not_found" }, 404);
	return c.json(updated, 200);
});

projectRoutes.post("/:projectId/copy", async (c) => {
	const sourceId = c.req.param("projectId");
	const body = (await c.req.json().catch(() => ({}))) as CopyProjectBody;
	const db = createDb(c.env.DB);
	const source = await loadProjectBundle(db, sourceId);
	if (!source) {
		return c.json({ error: "project_not_found" }, 404);
	}

	const newProjectId = crypto.randomUUID();
	const now = Date.now();
	const nextContext = mergeProjectContext(source.project.context, {
		...body.projectContext,
		entryOrigin: "duplicated",
	});

	await db.insert(schema.projects).values({
		id: newProjectId,
		name:
			body.name ??
			`${source.project.name.replace(/ · 设计项目$/, "")} · 复购副本`,
		contextJson: JSON.stringify(nextContext),
		status: "draft",
		createdAt: new Date(now),
		updatedAt: new Date(now),
	});

	for (const item of source.items) {
		const override = body.itemOverrides?.find(
			(o) => o.materialType === item.materialType,
		);
		const params = applyItemParamPatch(
			{
				...item.params,
				paramConfirmations: { ...DEFAULT_PARAM_CONFIRMATIONS },
			},
			{ ...body.paramsPatch, ...override?.params },
		);
		const content = mergeItemContent(
			mergeItemContent(item.content, body.contentPatch ?? {}),
			override?.content ?? {},
		);
		if (content.uploadSource) {
			content.uploadSource = {
				...content.uploadSource,
				userConfirmedRecognition: false,
				userConfirmedForDesign: false,
			};
		}

		await db.insert(schema.designItems).values({
			id: crypto.randomUUID(),
			projectId: newProjectId,
			templateId: item.templateId,
			source: "duplicated",
			materialType: item.materialType,
			name: item.name,
			paramsJson: JSON.stringify(params),
			contentJson: JSON.stringify(content),
			status: "draft",
			sortOrder: item.sortOrder,
			createdAt: new Date(now),
			updatedAt: new Date(now),
		});
	}

	const copied = await loadProjectBundle(db, newProjectId);
	return c.json(copied, 201);
});

projectRoutes.post("/:projectId/items/:itemId/upload", async (c) => {
	const projectId = c.req.param("projectId");
	const itemId = c.req.param("itemId");
	const body = (await c.req.json()) as RegisterUploadBody;
	const db = createDb(c.env.DB);

	const bundle = await loadProjectBundle(db, projectId);
	if (!bundle) return c.json({ error: "project_not_found" }, 404);
	const item = bundle.items.find((i) => i.id === itemId);
	if (!item) return c.json({ error: "item_not_found" }, 404);

	let assetKey: string | undefined;
	if (c.env.FILES && body.fileBase64 && body.mimeType) {
		const safeName = sanitizeUploadFileName(body.fileName || "upload.bin");
		assetKey = `projects/${projectId}/items/${itemId}/uploads/${crypto.randomUUID()}-${safeName}`;
		const binary = Uint8Array.from(atob(body.fileBase64), (ch) =>
			ch.charCodeAt(0),
		);
		await putDesignFile(c.env, assetKey, binary, body.mimeType);
	}

	const upload = createUploadSource({
		fileName: body.fileName,
		mimeType: body.mimeType,
		kind: body.kind,
		materialType: item.materialType,
		assetKey,
	});
	const nextContent = applyRecognitionToContent(item.content, upload);
	const nextParams = applyItemParamPatch(item.params, {
		finishedWidthMm: upload.recognition.suggestedWidthMm,
		finishedHeightMm: upload.recognition.suggestedHeightMm,
	});

	const now = Date.now();
	await db
		.update(schema.designItems)
		.set({
			contentJson: JSON.stringify(nextContent),
			paramsJson: JSON.stringify(nextParams),
			source: "upload",
			updatedAt: new Date(now),
		})
		.where(eq(schema.designItems.id, itemId));

	const updated = await loadProjectBundle(db, projectId);
	return c.json(updated);
});

projectRoutes.post("/:projectId/items/:itemId/upload/confirm", async (c) => {
	const projectId = c.req.param("projectId");
	const itemId = c.req.param("itemId");
	const body = (await c.req.json()) as ConfirmUploadBody;
	const db = createDb(c.env.DB);

	const bundle = await loadProjectBundle(db, projectId);
	if (!bundle) return c.json({ error: "project_not_found" }, 404);
	const item = bundle.items.find((i) => i.id === itemId);
	if (!item) return c.json({ error: "item_not_found" }, 404);
	if (!item.content.uploadSource) {
		return c.json({ error: "no_upload_pending" }, 400);
	}

	const upload = {
		...item.content.uploadSource,
		userConfirmedRecognition: body.confirmRecognition,
		userConfirmedForDesign: body.confirmForDesign,
	};
	const nextContent = { ...item.content, uploadSource: upload };
	const now = Date.now();

	await db
		.update(schema.designItems)
		.set({
			contentJson: JSON.stringify(nextContent),
			updatedAt: new Date(now),
		})
		.where(eq(schema.designItems.id, itemId));

	const updated = await loadProjectBundle(db, projectId);
	return c.json(updated);
});

projectRoutes.post(
	"/:projectId/items/:itemId/param-images/:paramKey",
	async (c) => {
		const projectId = c.req.param("projectId");
		const itemId = c.req.param("itemId");
		const paramKey = c.req.param("paramKey");
		const db = createDb(c.env.DB);

		const bundle = await loadProjectBundle(db, projectId);
		if (!bundle) return c.json({ error: "project_not_found" }, 404);
		const item = bundle.items.find((i) => i.id === itemId);
		if (!item) return c.json({ error: "item_not_found" }, 404);

		const spec = await getResolvedProductTypeSpec(db, item.materialType);
		const paramDef = spec.params.find((p) => p.key === paramKey);
		const extraIconSlot = paramKey.startsWith("extraIcon_");
		if ((!paramDef || paramDef.imageRule === "none") && !extraIconSlot) {
			return c.json({ error: "param_image_not_allowed" }, 400);
		}

		const form = await c.req.formData();
		const file = form.get("file");
		if (!(file instanceof File)) {
			return c.json({ error: "file_required" }, 400);
		}
		if (!file.type.startsWith("image/")) {
			return c.json({ error: "image_required" }, 400);
		}

		const safeName = sanitizeUploadFileName(file.name || "upload.png");
		const assetKey = `projects/${projectId}/items/${itemId}/params/${paramKey}/${crypto.randomUUID()}-${safeName}`;
		const stored = await putDesignFile(
			c.env,
			assetKey,
			file.stream(),
			file.type,
		);
		if (!stored) {
			return c.json({ error: "files_binding_missing" }, 503);
		}

		const image = {
			paramKey,
			fileName: safeName,
			mimeType: file.type,
			assetKey,
			uploadedAt: new Date().toISOString(),
		};
		const result = await mutateItemField(db, projectId, itemId, "contentJson", (row) =>
			upsertParamImage(parseItemContent(row, bundle.project.context), image));
		if (result.status !== "saved") {
			await c.env.FILES.delete(assetKey);
			return c.json({ error: "item_save_conflict" }, 409);
		}

		const updated = await loadProjectBundle(db, projectId);
		return c.json(updated);
	},
);

projectRoutes.patch("/:projectId/items/:itemId/content", async (c) => {
	const projectId = c.req.param("projectId");
	const itemId = c.req.param("itemId");
	const body = (await c.req.json()) as UpdateDesignItemContentBody;
	const db = createDb(c.env.DB);

	const bundle = await loadProjectBundle(db, projectId);
	if (!bundle) {
		return c.json({ error: "project_not_found" }, 404);
	}
	const result = await mutateItemField(db, projectId, itemId, "contentJson", (row) =>
		applyItemContentSnapshot(parseItemContent(row, bundle.project.context), body.content),
		body.expectedVersion);
	if (result.status === "missing") return c.json({ error: "item_not_found" }, 404);
	if (result.status === "invalid") return c.json({ error: "invalid_content" }, 400);
	if (result.status === "conflict") {
		c.header("X-LabelsKit-Save-Version", result.version);
		return c.json({ error: "item_save_conflict" }, 409);
	}
	c.header("X-LabelsKit-Save-Version", result.version);
	return c.json(await loadProjectBundle(db, projectId));
});

projectRoutes.patch("/:projectId/items/:itemId", async (c) => {
	const projectId = c.req.param("projectId");
	const itemId = c.req.param("itemId");
	const body = (await c.req.json()) as UpdateDesignItemParamsBody;
	const db = createDb(c.env.DB);

	// Quantity/confirmation edits must not re-derive the saved template geometry.
	const operationalFields = ["quantity", "leadTimeDaysMin", "leadTimeDaysMax", "paramConfirmations"];
	const result = await mutateItemField(db, projectId, itemId, "paramsJson", (row) => {
		try {
			const current = parseItemParams(row.paramsJson);
			return Object.keys(body.params ?? {}).every((key) => operationalFields.includes(key))
				? { ...current, ...body.params }
				: applyItemParamPatch(current, body.params);
		} catch {
			return null;
		}
	}, body.expectedVersion);
	if (result.status === "missing") return c.json({ error: "item_not_found" }, 404);
	if (result.status === "invalid") return c.json({ error: "invalid_params" }, 500);
	if (result.status === "conflict") {
		c.header("X-LabelsKit-Save-Version", result.version);
		return c.json({ error: "item_save_conflict" }, 409);
	}
	c.header("X-LabelsKit-Save-Version", result.version);
	return c.json(await loadProjectBundle(db, projectId));
});

projectRoutes.get("/:projectId/quote", async (c) => {
	const projectId = c.req.param("projectId");
	const db = createDb(c.env.DB);
	const bundle = await loadProjectBundle(db, projectId);
	if (!bundle) {
		return c.json({ error: "project_not_found" }, 404);
	}
	const locked = bundle.project.status === "pending_confirm";
	const productSpecs = await productSpecsForItems(
		db,
		bundle.items.map((i) => i.materialType),
	);
	return c.json(
		buildProjectQuotePayload(bundle.items, {
			projectConfirmed: locked,
			productSpecs,
		}),
	);
});

projectRoutes.get("/:projectId/work-orders", async (c) => {
	const projectId = c.req.param("projectId");
	const db = createDb(c.env.DB);
	const bundle = await loadProjectBundle(db, projectId);
	if (!bundle) {
		return c.json({ error: "project_not_found" }, 404);
	}
	const productSpecs = await productSpecsForItems(
		db,
		bundle.items.map((i) => i.materialType),
	);
	const payload = buildProjectQuotePayload(bundle.items, {
		projectConfirmed: bundle.project.status === "pending_confirm",
		productSpecs,
	});
	return c.json(
		buildWorkOrderBundle(
			bundle.project,
			bundle.items,
			payload.quote,
			payload.checks,
		),
	);
});

projectRoutes.get("/:projectId/items/:itemId/artwork.svg", async (c) => {
	const { projectId, itemId } = c.req.param();
	const db = createDb(c.env.DB);
	const bundle = await loadProjectBundle(db, projectId);
	if (!bundle) return c.json({ error: "project_not_found" }, 404);
	const item = bundle.items.find((candidate) => candidate.id === itemId);
	if (!item) return c.json({ error: "item_not_found" }, 404);
	if (itemNeedsWashLabelComposition(item)) {
		return c.json({ error: "wash_label_composition_required", itemIds: [itemId] }, 422);
	}
	const issues = itemCareIssues(item);
	if (issues.length) {
		return c.json({ error: "wash_label_care_invalid", items: [{ itemId, issues }] }, 422);
	}

	const spec = await getResolvedProductTypeSpec(db, item.materialType);
	const artwork = await buildFactoryArtwork(item, spec, factoryArtworkImageReader(c.env.FILES, item));
	if (!artwork) return c.json({ error: "invalid_artwork_dimensions" }, 422);

	return new Response(artwork.svg, {
		headers: {
			"Content-Type": "image/svg+xml; charset=utf-8",
			"Content-Disposition": `attachment; filename="${factoryArtworkFilename(projectId, itemId)}"`,
			"Cache-Control": "private, no-store",
			"Content-Security-Policy": "default-src 'none'; img-src data:; sandbox",
			"X-Content-Type-Options": "nosniff",
			[FACTORY_ARTWORK_WARNINGS_HEADER]: [...new Set(artwork.warnings.map(({ code }) => code))].join(","),
		},
	});
});

projectRoutes.get("/:projectId/export", async (c) => {
	const projectId = c.req.param("projectId");
	const db = createDb(c.env.DB);
	const bundle = await loadProjectBundle(db, projectId);
	if (!bundle) {
		return c.json({ error: "project_not_found" }, 404);
	}
	const productSpecs = await productSpecsForItems(
		db,
		bundle.items.map((i) => i.materialType),
	);
	const payload = buildProjectQuotePayload(bundle.items, {
		projectConfirmed: bundle.project.status === "pending_confirm",
		productSpecs,
	});
	const pack = buildDesignExportPackage(
		bundle.project,
		bundle.items,
		payload.quote,
		payload.checks,
	);
	const filename = `labelskit-${projectId.slice(0, 8)}-design-export.json`;
	return new Response(JSON.stringify(pack, null, 2), {
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Content-Disposition": `attachment; filename="${filename}"`,
		},
	});
});

projectRoutes.post("/:projectId/submit", async (c) => {
	const projectId = c.req.param("projectId");
	const body = (await c.req.json().catch(() => ({}))) as SubmitProjectBody;
	const db = createDb(c.env.DB);
	const snapshot = await loadProjectSnapshot(db, projectId);
	if (!snapshot) {
		return c.json({ error: "project_not_found" }, 404);
	}
	const { bundle } = snapshot;
	if (body.confirmQuote) {
		const itemIds = bundle.items.filter(itemNeedsWashLabelComposition).map((item) => item.id);
		if (itemIds.length) return c.json({ error: "wash_label_composition_required", itemIds }, 422);
		const items = bundle.items.map((item) => ({ itemId: item.id, issues: itemCareIssues(item) }))
			.filter(({ issues }) => issues.length > 0);
		if (items.length) return c.json({ error: "wash_label_care_invalid", items }, 422);
	}

	const productSpecs = await productSpecsForItems(
		db,
		bundle.items.map((i) => i.materialType),
	);
	const payload = buildProjectQuotePayload(bundle.items, {
		projectConfirmed: Boolean(body.confirmQuote),
		productSpecs,
	});

	if (body.confirmQuote) {
		if (payload.quote.status === "partial_pending") {
			return c.json(
				{
					error: "quote_not_lockable",
					reason: payload.quote.lockBlockedReason,
					quote: payload,
				},
				422,
			);
		}
		if (payload.projectCheckStatus === "risk") {
			return c.json(
				{
					error: "production_check_failed",
					quote: payload,
				},
				422,
			);
		}
	}

	const now = Date.now();
	const nextStatus = body.confirmQuote ? "pending_confirm" : "designing";
	const nextOrderMode =
		body.orderMode === "sample_first" || body.orderMode === "bulk_direct"
			? body.orderMode
			: undefined;
	const nextCustomerNote =
		typeof body.customerNote === "string"
			? body.customerNote.trim().slice(0, 300)
			: undefined;
	const nextContactName =
		typeof body.contactName === "string"
			? body.contactName.trim().slice(0, 80)
			: undefined;
	const nextContactInfo =
		typeof body.contactInfo === "string"
			? body.contactInfo.trim().slice(0, 120)
			: undefined;
	const hasContextUpdate =
		nextOrderMode !== undefined ||
		nextCustomerNote !== undefined ||
		nextContactName !== undefined ||
		nextContactInfo !== undefined;
	const nextContext: DesignProjectContext = hasContextUpdate
		? {
				...bundle.project.context,
				...(nextOrderMode !== undefined ? { orderMode: nextOrderMode } : {}),
				...(nextCustomerNote !== undefined
					? nextCustomerNote
						? { customerNote: nextCustomerNote }
						: { customerNote: undefined }
					: {}),
				...(nextContactName !== undefined
					? nextContactName
						? { contactName: nextContactName }
						: { contactName: undefined }
					: {}),
				...(nextContactInfo !== undefined
					? nextContactInfo
						? { contactInfo: nextContactInfo }
						: { contactInfo: undefined }
					: {}),
			}
		: bundle.project.context;
	const containsCare = bundle.items.some((item) => isCareLabelType(item.materialType));
	// A wash-label order must still match the rows used to validate its content and production checks.
	const itemScope = eq(schema.designItems.projectId, projectId);
	const conditions = !body.confirmQuote ? [] : containsCare
		? [
			sql`(select count(*) from ${schema.designItems} where ${itemScope}) = ${snapshot.rows.length}`,
			...snapshot.rows.map((row) => sql`exists (select 1 from ${schema.designItems} where
				${itemScope} and ${schema.designItems.id} = ${row.id} and
				${schema.designItems.contentJson} is ${row.contentJson} and ${schema.designItems.paramsJson} is ${row.paramsJson})`),
		]
		: [sql`not exists (select 1 from ${schema.designItems} where ${itemScope}
			and ${schema.designItems.materialType} = ${"single_end_care_label"})`];
	const result = await db
		.update(schema.projects)
		.set({
			status: nextStatus,
			...(hasContextUpdate ? { contextJson: JSON.stringify(nextContext) } : {}),
			updatedAt: new Date(now),
		})
		.where(and(eq(schema.projects.id, projectId), ...conditions));
	if (body.confirmQuote && !result.meta.changes) {
		return c.json({ error: "project_changed_during_submit" }, 409);
	}

	const updated = body.confirmQuote && containsCare
		? {
				...bundle,
				project: {
					...bundle.project,
					status: nextStatus,
					...(hasContextUpdate ? { context: nextContext } : {}),
				},
			}
		: await loadProjectBundle(db, projectId);
	if (!updated) {
		return c.json({ error: "project_not_found" }, 500);
	}

	const finalQuote = buildProjectQuotePayload(updated.items, {
		projectConfirmed: nextStatus === "pending_confirm",
		productSpecs,
	});
	const workOrders = buildWorkOrderBundle(
		updated.project,
		updated.items,
		finalQuote.quote,
		finalQuote.checks,
	);

	const response: SubmitProjectResponse = {
		project: updated.project,
		quote: finalQuote,
		workOrders,
		exportHint: `/api/projects/${projectId}/export`,
	};
	return c.json(response);
});

projectRoutes.get("/:projectId", async (c) => {
	const projectId = c.req.param("projectId");
	const db = createDb(c.env.DB);
	const bundle = await loadProjectBundle(db, projectId);
	if (!bundle) {
		return c.json({ error: "project_not_found" }, 404);
	}
	return c.json(bundle);
});