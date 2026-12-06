import type { Context, Next } from "hono";

/** MVP 管理口令：未配置 ADMIN_TOKEN 时跳过校验（仅开发/演示）。 */
export async function requireAdminToken(
	c: Context<{ Bindings: Env }>,
	next: Next,
): Promise<Response | void> {
	const expected = c.env.ADMIN_TOKEN;
	if (!expected) {
		await next();
		return;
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

export function adminAuthRequired(c: Context<{ Bindings: Env }>): boolean {
	return Boolean(c.env.ADMIN_TOKEN);
}