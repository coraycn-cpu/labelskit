import { Hono } from "hono";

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

	const obj = await c.env.FILES.get(key);
	if (!obj) {
		return c.json({ error: "object_not_found" }, 404);
	}

	const headers = new Headers();
	obj.writeHttpMetadata(headers);
	headers.set("etag", obj.httpEtag);
	headers.set("cache-control", "public, max-age=3600");

	return new Response(obj.body, { headers });
});