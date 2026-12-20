import { expect, test } from "bun:test";
import app from "../src/worker/index";

const adminToken = "test-admin-only";
const statusPath = "/api/admin/auth-status";
const readPath = "/api/admin/templates";
const writePath = "/api/admin/schemas/double_end_main_label";

test.each(["production", "staging", "development", undefined])(
	"缺少口令时后台读写均锁定（APP_ENV=%s）",
	async (APP_ENV) => {
		for (const ADMIN_TOKEN of [undefined, "", " \t "]) {
			// No data bindings: authentication must stop the request before any data access.
			const env = { APP_ENV, APP_VERSION: "test", ADMIN_TOKEN };
			const status = await app.request(statusPath, undefined, env);
			expect(status.status).toBe(200);
			expect(status.headers.get("Cache-Control")).toBe("no-store");
			expect(await status.json()).toEqual({ required: true, configured: false, ...(APP_ENV && { env: APP_ENV }) });

			const read = await app.request(readPath, undefined, env);
			const write = await app.request(writePath, { method: "PUT" }, env);
			for (const response of [read, write]) {
				expect(response.status).toBe(503);
				expect(await response.json()).toEqual({ error: "admin_token_not_configured" });
			}
			const health = await app.request("/api/health", undefined, env);
			expect(health.status).toBe(200);
			expect(await health.json()).toMatchObject({ ok: true, service: "labelskit" });
		}
	},
);

test("已配置口令时保留两个旧请求头，并拒绝缺失或错误口令", async () => {
	const env = { APP_ENV: "production", ADMIN_TOKEN: adminToken };
	const status = await app.request(statusPath, undefined, env);
	expect(await status.json()).toEqual({ required: true, configured: true, env: "production" });

	for (const headers of [{}, { "X-Admin-Token": "incorrect" }]) {
		const response = await app.request(writePath, { method: "PUT", headers }, env);
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({ error: "admin_unauthorized" });
	}

	for (const headers of [{ "X-Admin-Token": adminToken }, { Authorization: `Bearer ${adminToken}` }]) {
		const response = await app.request(writePath, { method: "PUT", headers }, env);
		// This route's existing validation response proves authentication passed without a write.
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({ error: "use_product_types_api" });
	}
});
