import { desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import type {
	AddProjectItemBody,
	ConfirmUploadBody,
	CopyProjectBody,
	CreateProjectFromCustomBody,
	CreateProjectFromDetailBody,
	CreateProjectFromSuiteBody,
	CreateProjectFromUploadBody,
	CreateProjectResponse,
	DesignItemParams,
	DesignProjectContext,
	ProjectBundleResponse,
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
import {
	contentFromProjectBrand,
	templateItemContent,
	applyItemContentSnapshot,
	mergeItemContent,
	type ItemContent,
} from "../../shared/item-content";
import type { MaterialType } from "../../shared/catalog";
import type { ProductTypeSpec } from "../../shared/product-types";
import { applyItemParamPatch } from "../../shared/item-params";
import {
	applyRecognitionToContent,
	createUploadSource,
} from "../../shared/upload-source";
import {
	buildPublishedStyleDetail,
	findCompanionStyleForProject,
	getStyleByIdOrSlug,
	getSuiteByIdOrSlug,
	getSuiteMemberStyles,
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
		return mergeItemContent(
			base,
			JSON.parse(row.contentJson) as Partial<ItemContent>,
		);
	} catch {
		return base;
	}
}

async function loadProjectBundle(
	db: ReturnType<typeof createDb>,
	projectId: string,
): Promise<ProjectBundleResponse | null> {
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

	return {
		project: {
			id: projectRow.id,
			name: projectRow.name,
			status: projectRow.status,
			context,
			createdAt: new Date(projectRow.createdAt).toISOString(),
		},
		items: items
			.sort((a, b) => a.sortOrder - b.sortOrder)
			.map((row) => ({
				id: row.id,
				projectId: row.projectId,
				templateId: row.templateId,
				source: row.source,
				materialType: row.materialType as DesignItemParams["materialType"],
				name: row.name,
				params: JSON.parse(row.paramsJson) as DesignItemParams,
				content: parseItemContent(row, context),
				status: row.status,
				sortOrder: row.sortOrder,
			})),
	};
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

projectRoutes.get("/", async (c) => {
	const db = createDb(c.env.DB);
	const limit = Math.min(
		50,
		Math.max(1, Number(c.req.query("limit") ?? "20") || 20),
	);
	const rows = await db
		.select()
		.from(schema.projects)
		.orderBy(desc(schema.projects.updatedAt))
		.limit(limit);

	const projects = await Promise.all(
		rows.map(async (row) => {
			const items = await db
				.select({ id: schema.designItems.id })
				.from(schema.designItems)
				.where(eq(schema.designItems.projectId, row.id));
			let entryOrigin: DesignProjectContext["entryOrigin"];
			try {
				entryOrigin = (
					JSON.parse(row.contextJson) as DesignProjectContext
				).entryOrigin;
			} catch {
				entryOrigin = undefined;
			}
			return {
				id: row.id,
				name: row.name,
				status: row.status,
				entryOrigin,
				itemCount: items.length,
				createdAt: new Date(row.createdAt).toISOString(),
				updatedAt: new Date(row.updatedAt).toISOString(),
			};
		}),
	);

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

	const memberStyles = await getSuiteMemberStyles(db, body.suiteId);
	if (memberStyles.length === 0) {
		return c.json({ error: "suite_has_no_members" }, 400);
	}

	const primary = memberStyles[0]!;
	const primaryDetail = await buildPublishedStyleDetail(db, primary);
	const context = mergeProjectContext(
		{
			...primaryDetail.projectDefaults,
			entryOrigin: "suite",
			sourceStyleId: primary.id,
			sourceStyleName: primary.name,
			sourceStyleSlug: primary.slug,
			sourceSuiteId: suite.id,
			sourceSuiteName: suite.name,
		},
		body.projectContext,
	);

	const projectId = crypto.randomUUID();
	const now = Date.now();
	const sharedQuantity =
		body.itemParams?.quantity ??
		primaryDetail.itemDefaults.quantity ??
		suite.moq;

	await db.insert(schema.projects).values({
		id: projectId,
		name: `${suite.name} · 设计项目`,
		contextJson: JSON.stringify(context),
		status: "draft",
		createdAt: new Date(now),
		updatedAt: new Date(now),
	});

	let firstItem: CreateProjectResponse["firstItem"] | null = null;

	for (let sortOrder = 0; sortOrder < memberStyles.length; sortOrder++) {
		const style = memberStyles[sortOrder]!;
		const detail = await buildPublishedStyleDetail(db, style);
		const params = mergeItemParams(detail.itemDefaults, {
			...body.itemParams,
			quantity: sharedQuantity,
		});
		const content = templateItemContent(
			style.materialType,
			context.brandName,
			context.targetLanguages,
		);
		const itemId = crypto.randomUUID();
		await db.insert(schema.designItems).values({
			id: itemId,
			projectId,
			templateId: style.id,
			source: "template",
			materialType: style.materialType,
			name: style.name,
			paramsJson: JSON.stringify(params),
			contentJson: JSON.stringify(content),
			status: "draft",
			sortOrder,
			createdAt: new Date(now),
			updatedAt: new Date(now),
		});

		if (sortOrder === 0) {
			firstItem = {
				id: itemId,
				projectId,
				templateId: style.id,
				source: "template",
				materialType: style.materialType,
				name: style.name,
				params,
				content,
				status: "draft",
				sortOrder: 0,
			};
		}
	}

	if (!firstItem) {
		return c.json({ error: "suite_create_failed" }, 500);
	}

	const response: CreateProjectResponse = {
		project: {
			id: projectId,
			name: `${suite.name} · 设计项目`,
			status: "draft",
			context,
			createdAt: new Date(now).toISOString(),
		},
		firstItem,
	};

	return c.json(response, 201);
});

projectRoutes.post("/:projectId/items", async (c) => {
	const projectId = c.req.param("projectId");
	const body = (await c.req.json()) as AddProjectItemBody;
	const db = createDb(c.env.DB);

	const bundle = await loadProjectBundle(db, projectId);
	if (!bundle) {
		return c.json({ error: "project_not_found" }, 404);
	}

	if (
		bundle.items.some((item) => item.materialType === body.materialType)
	) {
		return c.json({ error: "material_type_already_in_project" }, 409);
	}

	let params: DesignItemParams;
	let itemName: string;
	let itemSource = "template";

	if (usesCustomItemDefaults(bundle.project.context)) {
		params = buildCustomItemParams(body.materialType, {
			quantity: bundle.items[0]?.params.quantity,
		});
		itemName = customItemDisplayName(body.materialType);
		itemSource = bundle.project.context.entryOrigin === "upload" ? "upload" : "custom";
	} else {
		const sourceStyleId = bundle.project.context.sourceStyleId;
		const style = await findCompanionStyleForProject(
			db,
			sourceStyleId,
			body.materialType,
		);
		if (!style) {
			return c.json({ error: "companion_style_not_found" }, 404);
		}

		const detail = await buildPublishedStyleDetail(db, style);
		params = mergeItemParams(detail.itemDefaults, {
			quantity: bundle.items[0]?.params.quantity,
		});
		itemName = style.name;
	}

	const itemId = crypto.randomUUID();
	const now = Date.now();
	const sortOrder =
		bundle.items.reduce((max, i) => Math.max(max, i.sortOrder), -1) + 1;

	const itemContent = templateItemContent(
		body.materialType,
		bundle.project.context.brandName,
		bundle.project.context.targetLanguages,
	);

	await db.insert(schema.designItems).values({
		id: itemId,
		projectId,
		templateId: null,
		source: itemSource,
		materialType: body.materialType,
		name: itemName,
		paramsJson: JSON.stringify(params),
		contentJson: JSON.stringify(itemContent),
		status: "draft",
		sortOrder,
		createdAt: new Date(now),
		updatedAt: new Date(now),
	});

	const updated = await loadProjectBundle(db, projectId);
	return c.json(updated, 201);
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

		const nextContent = upsertParamImage(item.content, {
			paramKey,
			fileName: safeName,
			mimeType: file.type,
			assetKey,
			uploadedAt: new Date().toISOString(),
		});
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
	const item = bundle.items.find((i) => i.id === itemId);
	if (!item) {
		return c.json({ error: "item_not_found" }, 404);
	}

	// 仅 design_items.content_json；不回写产品类型/模板定义
	const next = applyItemContentSnapshot(item.content, body.content);
	const now = Date.now();

	await db
		.update(schema.designItems)
		.set({
			contentJson: JSON.stringify(next),
			updatedAt: new Date(now),
		})
		.where(eq(schema.designItems.id, itemId));

	const updated = await loadProjectBundle(db, projectId);
	return c.json(updated);
});

projectRoutes.patch("/:projectId/items/:itemId", async (c) => {
	const projectId = c.req.param("projectId");
	const itemId = c.req.param("itemId");
	const body = (await c.req.json()) as UpdateDesignItemParamsBody;
	const db = createDb(c.env.DB);

	const row = await db
		.select()
		.from(schema.designItems)
		.where(eq(schema.designItems.id, itemId))
		.get();

	if (!row || row.projectId !== projectId) {
		return c.json({ error: "item_not_found" }, 404);
	}

	let current: DesignItemParams;
	try {
		current = JSON.parse(row.paramsJson) as DesignItemParams;
	} catch {
		return c.json({ error: "invalid_params" }, 500);
	}

	// 仅 design_items.params_json；模板 parameter_presets 不被修改
	const next = applyItemParamPatch(current, body.params);
	const now = Date.now();

	await db
		.update(schema.designItems)
		.set({
			paramsJson: JSON.stringify(next),
			updatedAt: new Date(now),
		})
		.where(eq(schema.designItems.id, itemId));

	const updated = await loadProjectBundle(db, projectId);
	return c.json(updated);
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
	const bundle = await loadProjectBundle(db, projectId);
	if (!bundle) {
		return c.json({ error: "project_not_found" }, 404);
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
	await db
		.update(schema.projects)
		.set({
			status: nextStatus,
			updatedAt: new Date(now),
		})
		.where(eq(schema.projects.id, projectId));

	const updated = await loadProjectBundle(db, projectId);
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