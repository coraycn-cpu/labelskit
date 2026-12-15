import type { Context, Next } from "hono";

/** staging / production 视为公网环境，必须配置 ADMIN_TOKEN（Cloudflare secret）。 */
export function isAdminRemoteEnv(env: Env): boolean {
	return env.APP_ENV === "staging" || env.APP_ENV === "production";
}

export function adminTokenConfigured(env: Env): boolean {
	const token = env.ADMIN_TOKEN;
	return typeof token === "string" && token.trim().length > 0;
}

/**
 * 前台是否应显示管理口令登录。
 * 公网环境恒为 true；本地仅在已配置 ADMIN_TOKEN 时为 true。
 */
export function adminAuthRequired(c: Context<{ Bindings: Env }>): boolean {
	if (isAdminRemoteEnv(c.env)) return true;
	return adminTokenConfigured(c.env);
}

/** 公网环境未配置密钥时，拒绝所有后台写操作（及读接口，避免数据泄露）。 */
export async function requireAdminToken(
	c: Context<{ Bindings: Env }>,
	next: Next,
): Promise<Response | void> {
	const remote = isAdminRemoteEnv(c.env);
	const expected = c.env.ADMIN_TOKEN?.trim() ?? "";

	if (remote && !expected) {
		return c.json({ error: "admin_token_not_configured" }, 503);
	}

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