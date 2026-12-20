import { readdir, readFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";

const requireWrangler = createRequire(import.meta.resolve("wrangler/package.json"));
const { Miniflare } = requireWrangler("miniflare");
const root = new URL("../", import.meta.url);
const client = new URL("dist/client/", root);
const migrations = new URL("src/worker/db/migrations/", root);
const origin = "https://labelskit.test";
const adminToken = "browser-fixture-admin";
const adminHeaders = { "X-Admin-Token": adminToken };
const mainOut = resolve(process.cwd(), process.argv[2]);
const careOut = resolve(process.cwd(), process.argv[3]);

const artifact = await readFile(new URL("dist/labelskit/index.js", root), "utf8");
const worker = new Miniflare({
	workers: [{
		config: {
			name: "schematic-shot",
			compatibilityDate: "2026-08-18",
			manifest: { mainModule: "index.js", modules: { "index.js": { type: "esm", contents: artifact } } },
			env: {
				DB: { type: "d1", id: "schematic-shot" },
				FILES: { type: "r2", name: "schematic-shot" },
				APP_ENV: { type: "text", value: "development" },
				ADMIN_TOKEN: { type: "text", value: adminToken },
			},
		},
	}],
});
const db = await worker.getD1Database("DB");
for (const migration of (await readdir(migrations)).filter((n) => n.endsWith(".sql")).sort()) {
	const sql = await readFile(new URL(migration, migrations), "utf8");
	await db.batch(sql.split("--> statement-breakpoint").map((p) => p.trim()).filter(Boolean).map((p) => db.prepare(p)));
}
const { templates } = await (await worker.dispatchFetch(`${origin}/api/admin/templates`, { headers: adminHeaders })).json();
const mainTpl = templates.find((t) => t.materialType === "double_end_main_label");
const careTpl = templates.find((t) => t.materialType === "single_end_care_label");
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 1200 } });
await page.route("**/*", async (route) => {
	const request = route.request();
	const url = new URL(request.url());
	if (url.origin !== origin) return route.abort();
	if (url.pathname.startsWith("/api/")) {
		const response = await worker.dispatchFetch(request.url(), { method: request.method(), headers: request.headers(), body: request.postDataBuffer() ?? undefined });
		return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
	}
	const file = url.pathname.startsWith("/assets/") ? url.pathname.slice(1) : "index.html";
	return route.fulfill({ path: new URL(file, client).pathname });
});
await page.goto(`${origin}/admin`);
await page.getByLabel("管理口令").fill(adminToken);
await page.getByRole("button", { name: "进入后台" }).click();
async function shot(tpl, outPath) {
	await page.locator("aside button").filter({ hasText: tpl.name.slice(0, 6) }).first().click();
	const el = page.locator(`[data-blank-preview][data-material-type="${tpl.materialType}"]`);
	await el.waitFor({ state: "visible" });
	await mkdir(dirname(outPath), { recursive: true });
	await el.screenshot({ path: outPath });
}
await shot(mainTpl, mainOut);
await shot(careTpl, careOut);
await browser.close();
await worker.dispose();