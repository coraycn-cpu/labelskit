import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type {
	CreateProjectFromDetailBody,
	CreateProjectResponse,
	DesignItemParams,
	DesignProjectContext,
	ProjectBundleResponse,
} from "../../shared/design";
import { buildStyleDetail } from "../catalog/detail";
import { getStyleByIdOrSlug } from "../catalog/query";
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

projectRoutes.post("/from-detail", async (c) => {
	const body = (await c.req.json()) as CreateProjectFromDetailBody;
	const style = getStyleByIdOrSlug(body.sourceStyleId);
	if (!style) {
		return c.json({ error: "style_not_found" }, 404);
	}

	const detail = buildStyleDetail(style);
	const context = mergeProjectContext(
		detail.projectDefaults,
		body.projectContext,
	);
	const params = mergeItemParams(detail.itemDefaults, body.itemParams);

	const projectId = crypto.randomUUID();
	const itemId = crypto.randomUUID();
	const now = Date.now();

	const db = createDb(c.env.DB);

	await db.insert(schema.projects).values({
		id: projectId,
		name: `${style.name} · 设计项目`,
		contextJson: JSON.stringify(context),
		status: "draft",
		createdAt: new Date(now),
		updatedAt: new Date(now),
	});

	await db.insert(schema.designItems).values({
		id: itemId,
		projectId,
		/** Mock catalog ids are not in `templates` yet — link via paramsJson. */
		templateId: null,
		source: "template",
		materialType: style.materialType,
		name: style.name,
		paramsJson: JSON.stringify(params),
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
			status: "draft",
			sortOrder: 0,
		},
	};

	return c.json(response, 201);
});

projectRoutes.get("/:projectId", async (c) => {
	const projectId = c.req.param("projectId");
	const db = createDb(c.env.DB);

	const projectRow = await db
		.select()
		.from(schema.projects)
		.where(eq(schema.projects.id, projectId))
		.get();

	if (!projectRow) {
		return c.json({ error: "project_not_found" }, 404);
	}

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

	const response: ProjectBundleResponse = {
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
				status: row.status,
				sortOrder: row.sortOrder,
			})),
	};

	return c.json(response);
});