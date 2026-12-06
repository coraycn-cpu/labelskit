import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type {
	AddProjectItemBody,
	CreateProjectFromDetailBody,
	CreateProjectResponse,
	DesignItemParams,
	DesignProjectContext,
	ProjectBundleResponse,
	SubmitProjectBody,
	SubmitProjectResponse,
	UpdateDesignItemContentBody,
	UpdateDesignItemParamsBody,
} from "../../shared/design";
import { buildProjectQuotePayload } from "../../shared/quote";
import { buildDesignExportPackage, buildWorkOrderBundle } from "../../shared/work-order";
import {
	contentFromProjectBrand,
	mergeItemContent,
	type ItemContent,
} from "../../shared/item-content";
import { applyItemParamPatch } from "../../shared/item-params";
import {
	buildPublishedStyleDetail,
	findCompanionStyleForProject,
	getStyleByIdOrSlug,
} from "../catalog/store";
import { createDb, schema } from "../db";

export const projectRoutes = new Hono<{ Bindings: Env }>();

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
	return { ...base, ...patch };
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

projectRoutes.post("/from-detail", async (c) => {
	const body = (await c.req.json()) as CreateProjectFromDetailBody;
	const db = createDb(c.env.DB);
	const style = await getStyleByIdOrSlug(db, body.sourceStyleId);
	if (!style) {
		return c.json({ error: "style_not_found" }, 404);
	}

	const detail = await buildPublishedStyleDetail(db, style);
	const context = mergeProjectContext(
		detail.projectDefaults,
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

	const initialContent = contentFromProjectBrand(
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
	const params = mergeItemParams(detail.itemDefaults, {
		quantity: bundle.items[0]?.params.quantity,
	});

	const itemId = crypto.randomUUID();
	const now = Date.now();
	const sortOrder =
		bundle.items.reduce((max, i) => Math.max(max, i.sortOrder), -1) + 1;

	const itemContent = contentFromProjectBrand(
		bundle.project.context.brandName,
		bundle.project.context.targetLanguages,
	);

	await db.insert(schema.designItems).values({
		id: itemId,
		projectId,
		templateId: null,
		source: "template",
		materialType: style.materialType,
		name: style.name,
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

	const next = mergeItemContent(item.content, body.content);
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
	return c.json(
		buildProjectQuotePayload(bundle.items, {
			projectConfirmed: locked,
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
	const payload = buildProjectQuotePayload(bundle.items, {
		projectConfirmed: bundle.project.status === "pending_confirm",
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
	const payload = buildProjectQuotePayload(bundle.items, {
		projectConfirmed: bundle.project.status === "pending_confirm",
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

	const payload = buildProjectQuotePayload(bundle.items, {
		projectConfirmed: Boolean(body.confirmQuote),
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