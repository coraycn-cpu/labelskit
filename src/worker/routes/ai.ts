import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { AiAssistRequest } from "../../shared/ai-assist";
import type { DesignItemParams } from "../../shared/design";
import {
	DEFAULT_ITEM_CONTENT,
	type ItemContent,
	mergeItemContent,
} from "../../shared/item-content";
import { runMockAiAssist } from "../ai/mock-assist";
import { createDb, schema } from "../db";

export const aiRoutes = new Hono<{ Bindings: Env }>();

aiRoutes.post("/assist", async (c) => {
	const body = (await c.req.json()) as AiAssistRequest;
	const db = createDb(c.env.DB);

	const projectRow = await db
		.select()
		.from(schema.projects)
		.where(eq(schema.projects.id, body.projectId))
		.get();

	const itemRow = await db
		.select()
		.from(schema.designItems)
		.where(eq(schema.designItems.id, body.itemId))
		.get();

	if (
		!projectRow ||
		!itemRow ||
		itemRow.projectId !== body.projectId
	) {
		return c.json({ error: "not_found" }, 404);
	}

	let params: DesignItemParams;
	let content: ItemContent;
	try {
		params = JSON.parse(itemRow.paramsJson) as DesignItemParams;
		content = mergeItemContent(
			DEFAULT_ITEM_CONTENT,
			JSON.parse(itemRow.contentJson || "{}") as Partial<ItemContent>,
		);
	} catch {
		return c.json({ error: "invalid_item_state" }, 500);
	}

	const request: AiAssistRequest = {
		...body,
		content,
		params,
		projectBrandName: body.projectBrandName,
	};

	const response = runMockAiAssist(request);
	return c.json(response);
});