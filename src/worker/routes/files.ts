import { Hono } from "hono";
import { privateSampleTemplateId } from "../../shared/blank-label";
import { getAdminTemplate } from "../catalog/store";
import { createDb } from "../db";

export const fileRoutes = new Hono<{ Bindings: Env }>();

fileRoutes.get("/*", async (c) => {
	if (!c.env.FILES) {
		return c.json({ error: "files_binding_missing" }, 503);
	}
	const prefix = "/api/files/";
	const path = c.req.path;
	if (!path.startsWith(prefix)) {
		return c.json({ error: "not_found" }, 404);
	}
	const key = decodeURIComponent(path.slice(prefix.length));
	if (!key || key.includes("..")) {
		return c.json({ error: "invalid_key" }, 400);
	}

	const sampleTemplateId = privateSampleTemplateId(key);
	if (sampleTemplateId) {
		const template = await getAdminTemplate(createDb(c.env.DB), sampleTemplateId);
		const publishedKeys = template?.sewingSpec.publicSampleAssetKeys;
		if (!Array.isArray(publishedKeys) || !publishedKeys.includes(key)) {
			return c.json({ error: "object_not_found" }, 404);
		}
	}
	const obj = await c.env.FILES.get(key);
	if (!obj) {
		return c.json({ error: "object_not_found" }, 404);
	}

	const headers = new Headers();
	obj.writeHttpMetadata(headers);
	headers.set("etag", obj.httpEtag);
	headers.set("cache-control", sampleTemplateId ? "no-store" : "public, max-age=3600");
	if (sampleTemplateId) {
		headers.set("content-security-policy", "default-src 'none'; sandbox");
		headers.set("x-content-type-options", "nosniff");
	}

	return new Response(obj.body, { headers });
});