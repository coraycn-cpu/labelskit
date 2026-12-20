import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";

const requireWrangler = createRequire(import.meta.resolve("wrangler/package.json"));
const { Miniflare } = requireWrangler("miniflare");
const root = new URL("../", import.meta.url);
const client = new URL("dist/client/", root);
const migrations = new URL("src/worker/db/migrations/", root);
const origin = "https://labelskit.test";
let worker;
let browser;
const pageErrors = [];

before(async () => {
	const artifact = await readFile(new URL("dist/labelskit/index.js", root), "utf8");
	worker = new Miniflare({
		workers: [{ config: {
			name: "browser-workbench",
			compatibilityDate: "2026-08-18",
			manifest: { mainModule: "index.js", modules: { "index.js": { type: "esm", contents: artifact } } },
			env: { DB: { type: "d1", id: "browser-workbench" } },
		} }],
	});
	const db = await worker.getD1Database("DB");
	for (const migration of (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort()) {
		const sql = await readFile(new URL(migration, migrations), "utf8");
		await db.batch(sql.split("--> statement-breakpoint").map((part) => part.trim())
			.filter(Boolean).map((part) => db.prepare(part)));
	}
	browser = await chromium.launch(process.env.CHROME_PATH
		? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
});

after(async () => {
	await browser?.close();
	await worker?.dispose();
});

async function newPage(beforeDispatch) {
	const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
	page.setDefaultTimeout(7500);
	page.on("pageerror", (error) => pageErrors.push(error.message));
	await page.route("**/*", async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		if (url.origin !== origin) return route.abort();
		if (url.pathname.startsWith("/api/")) {
			await beforeDispatch?.(request);
			const response = await worker.dispatchFetch(request.url(), {
				method: request.method(),
				headers: request.headers(),
				body: request.postDataBuffer() ?? undefined,
			});
			return route.fulfill({
				status: response.status,
				headers: Object.fromEntries(response.headers),
				body: Buffer.from(await response.arrayBuffer()),
			});
		}
		// Browser serves only built assets through request interception; no preview server.
		const file = url.pathname.startsWith("/assets/") ? url.pathname.slice(1) : "index.html";
		return route.fulfill({ path: new URL(file, client).pathname });
	});
	return page;
}

async function drag(page, locator, dx, dy) {
	const box = await locator.boundingBox();
	assert.ok(box);
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + dx, y + dy, { steps: 5 });
	await page.mouse.up();
}

function readUi(page, id) {
	return page.evaluate((projectId) => JSON.parse(localStorage.getItem(`labelskit:canvas-ui:v1:${projectId}`)), id);
}

test("首页选齐后三标同屏，整标、平移和标内元素各自写入正确坐标", async () => {
	const page = await newPage();
	try {
		await page.goto(origin);
		await page.getByRole("button", { name: "自选模板", exact: true }).click();
		await page.getByRole("button", { name: /^选择主唛：/ }).first().click();
		await page.getByRole("button", { name: /^码标\s*未选择/ }).click();
		await page.getByRole("button", { name: /^选择码标：/ }).first().click();
		await page.getByRole("button", { name: /^洗标\s*未选择/ }).click();
		await page.getByRole("button", { name: /^选择洗标：/ }).first().click();
		await page.getByRole("button", { name: "确认并进入画板" }).click();
		await page.waitForURL(/\/canvas\?projectId=/);
		const projectId = new URL(page.url()).searchParams.get("projectId");
		const surface = page.getByRole("application", { name: "毫米画板" });
		await surface.locator("[data-canvas-item]").nth(2).waitFor();
		const viewport = await surface.boundingBox();
		for (const label of await surface.locator("[data-canvas-item]").all()) {
			const box = await label.boundingBox();
			assert.ok(box.x >= viewport.x && box.x + box.width <= viewport.x + viewport.width);
			assert.ok(box.y >= viewport.y && box.y + box.height <= viewport.y + viewport.height);
		}
		const original = await readUi(page, projectId);
		await drag(page, surface.locator("[data-item-move-handle]").nth(1), 24, 21);
		const moved = await readUi(page, projectId);
		assert.equal(moved.viewport.panX, original.viewport.panX);
		assert.equal(moved.viewport.panY, original.viewport.panY);
		assert.notEqual(moved.selectedItemId, original.selectedItemId);
		assert.notDeepEqual(moved.itemPositions[moved.selectedItemId], original.itemPositions[moved.selectedItemId]);

		await page.keyboard.down("Space");
		await drag(page, surface.locator("[data-canvas-active]"), 20, -14);
		await page.keyboard.up("Space");
		const panned = await readUi(page, projectId);
		assert.notEqual(panned.viewport.panX, moved.viewport.panX);
		assert.deepEqual(panned.itemPositions, moved.itemPositions);

		const sizeText = surface.locator('[data-canvas-active] [data-canvas-element="sizeLabel"]');
		const saved = page.waitForResponse((response) =>
			response.url().includes(`/items/${moved.selectedItemId}/content`) &&
			response.request().method() === "PATCH" &&
			response.request().postDataJSON().content.canvasElements?.sizeLabel);
		await drag(page, sizeText, 0, 7);
		assert.equal((await saved).status(), 200);
		const edited = await readUi(page, projectId);
		assert.deepEqual(edited.viewport, panned.viewport);
		assert.deepEqual(edited.itemPositions, panned.itemPositions);
		assert.equal(await surface.locator("[data-canvas-item]").count(), 3);

		await page.getByRole("button", { name: "预览生产工单" }).click();
		const downloadEvent = page.waitForEvent("download");
		await page.getByRole("button", { name: /^下载工厂稿 SVG：.*码标/ }).click();
		const download = await downloadEvent;
		assert.ok(download.suggestedFilename().endsWith("-artwork.svg"));
		const svg = await readFile(await download.path(), "utf8");
		const artwork = await page.evaluate((source) => {
			const doc = new DOMParser().parseFromString(source, "image/svg+xml");
			if (doc.querySelector("parsererror")) throw new Error("SVG XML is invalid");
			return {
				width: doc.documentElement.getAttribute("width"),
				height: doc.documentElement.getAttribute("height"),
				data: JSON.parse(doc.querySelector("#labelskit-production").textContent),
			};
		}, svg);
		assert.equal(artwork.width, `${artwork.data.finishedMm.width}mm`);
		assert.equal(artwork.height, `${artwork.data.finishedMm.height}mm`);
		assert.equal(artwork.data.itemId, moved.selectedItemId);
		assert.ok(artwork.data.expandedMm.width > 0);
		assert.ok(artwork.data.warnings.some(({ code }) => code === "live_text"));
		assert.deepEqual(pageErrors, []);
	} finally {
		await page.close();
	}
});

test("保存版本冲突保留本标签页草稿，只有主动重试才覆盖", async () => {
	const initial = await worker.dispatchFetch(`${origin}/api/projects/from-detail`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ sourceStyleId: "tpl-single-end-main-street" }),
	});
	assert.equal(initial.status, 201);
	const { project, firstItem } = await initial.json();
	const itemPath = `${origin}/api/projects/${project.id}/items/${firstItem.id}/content`;
	const page = await newPage();
	try {
		await page.goto(`${origin}/canvas?projectId=${project.id}`);
		const logo = page.locator('[data-canvas-element="logoText"]');
		await logo.waitFor();
		const externalSave = await worker.dispatchFetch(itemPath, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ content: { logoText: "另一窗口的新稿" } }),
		});
		assert.equal(externalSave.status, 200);
		await logo.dblclick();
		const input = logo.locator("input");
		await input.fill("这里的手工草稿");
		await input.press("Escape");
		const retry = page.getByRole("button", { name: "已保存稿有更新 · 用当前草稿重试" });
		await retry.waitFor();
		assert.match(await logo.textContent(), /这里的手工草稿/);
		const beforeRetry = await worker.dispatchFetch(`${origin}/api/projects/${project.id}`);
		assert.equal((await beforeRetry.json()).items[0].content.logoText, "另一窗口的新稿");
		const saved = page.waitForResponse((response) =>
			response.url() === itemPath && response.request().method() === "PATCH");
		await retry.click();
		assert.equal((await saved).status(), 200);
		const afterRetry = await worker.dispatchFetch(`${origin}/api/projects/${project.id}`);
		assert.equal((await afterRetry.json()).items[0].content.logoText, "这里的手工草稿");
		assert.deepEqual(pageErrors, []);
	} finally {
		await page.close();
	}
});

test("主唛保存未返回时在工作台补两标并刷新，仍保留原稿", { timeout: 30_000 }, async () => {
	const initial = await worker.dispatchFetch(`${origin}/api/projects/from-detail`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ sourceStyleId: "tpl-single-end-main-street" }),
	});
	assert.equal(initial.status, 201);
	const { project, firstItem } = await initial.json();
	let completeSave;
	const waitForRelease = new Promise((resolve) => { completeSave = resolve; });
	let contact;
	const contacted = new Promise((resolve) => { contact = resolve; });
	const editedBrand = "保留这份主唛末稿";
	const page = await newPage(async (request) => {
		if (request.method() === "PATCH" &&
			request.url().endsWith(`/items/${firstItem.id}/content`) &&
			request.postDataJSON().content.logoText === editedBrand) {
			contact();
			await waitForRelease;
		}
	});
	try {
		await page.goto(`${origin}/canvas?projectId=${project.id}`);
		const surface = page.getByRole("application", { name: "毫米画板" });
		const logo = surface.locator('[data-canvas-element="logoText"]');
		await logo.dblclick();
		const input = logo.locator("input");
		await input.fill(editedBrand);
		await input.press("Escape");
		await contacted;
		await page.getByRole("button", { name: "＋ 码标", exact: true }).click();
		await page.getByRole("button", { name: /^选择码标：/ }).first().click();
		await page.getByRole("button", { name: "添加此标" }).click();
		await surface.locator("[data-canvas-item]").nth(1).waitFor();
		await page.getByRole("button", { name: "＋ 洗水标", exact: true }).click();
		await page.getByRole("button", { name: /^选择洗标：/ }).first().click();
		await page.getByRole("button", { name: "添加此标" }).click();
		await surface.locator("[data-canvas-item]").nth(2).waitFor();
		assert.match(await logo.textContent(), /保留这份主唛末稿/);
		assert.equal(new URL(page.url()).searchParams.get("projectId"), project.id);
		const saved = page.waitForResponse((response) =>
			response.url().endsWith(`/items/${firstItem.id}/content`) &&
			response.request().method() === "PATCH");
		completeSave();
		assert.equal((await saved).status(), 200);
		await page.reload({ waitUntil: "domcontentloaded" });
		await surface.locator("[data-canvas-item]").nth(2).waitFor();
		assert.match(await logo.textContent(), /保留这份主唛末稿/);
		assert.deepEqual(pageErrors, []);
	} finally {
		completeSave();
		await page.close();
	}
});

test("两端折的模板规格待核实：画布提示，工单只阻止该件下载", async () => {
	const initial = await worker.dispatchFetch(`${origin}/api/projects/from-selection`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ items: ["tpl-double-end-main-minimal", "tpl-size-sport", "tpl-care-natural"]
			.map((styleId) => ({ styleId })) }),
	});
	assert.equal(initial.status, 201);
	const { project } = await initial.json();
	const page = await newPage();
	try {
		await page.goto(`${origin}/canvas?projectId=${project.id}`);
		await page.getByText("当前模板不能确认这件物料的正面可印区。", { exact: false }).waitFor();
		await page.getByRole("button", { name: "预览生产工单" }).click();
		await page.getByText("模板的正面可印区尚未确认，此件暂不可下载。").waitFor();
		assert.ok(await page.getByRole("button", { name: /^下载工厂稿 SVG：.*主唛/ }).isDisabled());
		assert.ok(await page.getByRole("button", { name: /^下载工厂稿 SVG：.*码标/ }).isEnabled());
		assert.ok(await page.getByRole("button", { name: /^下载工厂稿 SVG：.*洗/ }).isEnabled());
		assert.deepEqual(pageErrors, []);
	} finally {
		await page.close();
	}
});
