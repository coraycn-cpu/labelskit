import type { Context, Next } from "hono";

export function adminTokenConfigured(env: Env): boolean {
	return Boolean(adminToken(env));
}

function adminToken(env: Env): string {
	return typeof env.ADMIN_TOKEN === "string" ? env.ADMIN_TOKEN.trim() : "";
}

/** 后台始终需要口令；APP_ENV 仅用于展示，不参与授权。 */
export async function requireAdminToken(
	c: Context<{ Bindings: Env }>,
	next: Next,
): Promise<Response | void> {
	const expected = adminToken(c.env);

	if (!expected) {
		return c.json({ error: "admin_token_not_configured" }, 503);
	}

	const auth = c.req.header("Authorization");
	const headerToken = c.req.header("X-Admin-Token");
	const bearer =
		auth?.startsWith("Bearer ") ? auth.slice("Bearer ".length).trim() : null;
	const token = bearer || headerToken?.trim();

	if (!token || token !== expected) {
		return c.json({ error: "admin_unauthorized" }, 401);
	}

	await next();
}