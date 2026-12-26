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
const adminToken = "browser-fixture-admin";
const adminHeaders = { "X-Admin-Token": adminToken };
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
			env: {
				DB: { type: "d1", id: "browser-workbench" },
				FILES: { type: "r2", name: "browser-workbench" },
				APP_ENV: { type: "text", value: "development" },
				ADMIN_TOKEN: { type: "text", value: adminToken },
			},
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
			const override = await beforeDispatch?.(request);
			const response = override instanceof Response ? override : await worker.dispatchFetch(request.url(), {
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
		const file =
			url.pathname.startsWith("/assets/") || url.pathname.startsWith("/materials/")
				? url.pathname.slice(1)
				: "index.html";
		return route.fulfill({ path: new URL(file, client).pathname });
	});
	return page;
}

async function drag(page, locator, dx, dy, startOffset = 0) {
	const box = await locator.boundingBox();
	assert.ok(box);
	const x = box.x + box.width / 2 + startOffset;
	const y = box.y + box.height / 2 + startOffset;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + dx, y + dy, { steps: 5 });
	await page.mouse.up();
}

function readUi(page, id) {
	return page.evaluate((projectId) => JSON.parse(localStorage.getItem(`labelskit:canvas-ui:v1:${projectId}`)), id);
}

test("后台实样图保留手填值，解析须确认，保存后才沿原入口发布", async () => {
	await worker.dispatchFetch(`${origin}/api/admin/templates`, { headers: adminHeaders });
	const created = await worker.dispatchFetch(`${origin}/api/admin/templates`, {
		method: "POST", headers: { "Content-Type": "application/json", ...adminHeaders },
		body: JSON.stringify({
			name: "浏览器实样草稿", materialType: "double_end_main_label",
			defaultMaterial: "手填原值", referencePriceCents: 50,
		}),
	});
	assert.equal(created.status, 201);
	const { template: { id } } = await created.json();
	const path = `/api/admin/templates/${id}`;
	let attempts = 0;
	const page = await newPage(async (request) => {
		if (!request.url().endsWith(`${path}/physical-case-analysis`)) return;
		attempts += 1;
		if (attempts === 1) return Response.json({ error: "sample_ai_failed" }, { status: 502 });
		const { assetKey } = request.postDataJSON();
		const { template } = await (await worker.dispatchFetch(origin + path, { headers: adminHeaders })).json();
		return Response.json({
			assetKey, templateUpdatedAt: template.updatedAt, targetMaterialType: "double_end_main_label",
			findings: {
				material: { value: { id: "mat-satin-label", name: "缎面标签" }, source: "inferred" },
				printedText: { value: "Sample OCR", source: "ocr" },
				iconIds: { value: ["registered_mark"], source: "visible" },
			},
		});
	});
	try {
		await page.goto(`${origin}/admin`);
		const tokenInput = page.getByLabel("管理口令");
		await tokenInput.fill("incorrect");
		await page.getByRole("button", { name: "进入后台" }).click();
		await page.getByRole("alert").getByText("管理口令错误或已过期，请重新输入").waitFor();
		await tokenInput.fill(adminToken);
		await page.getByRole("button", { name: "进入后台" }).click();
		await page.getByRole("button", { name: /^浏览器实样草稿/ }).waitFor();
		const name = page.getByLabel("名称");
		await name.fill("尚未保存的手填值");
		const publish = page.getByRole("button", { name: "发布到样式库" });
		await page.getByLabel("上传实物案例").setInputFiles({
			name: "sample.png", mimeType: "image/png",
			buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=", "base64"),
		});
		const img = page.getByRole("img", { name: "实物案例" });
		await img.waitFor();
		await img.evaluate((el) => el.decode());
		assert.equal(await name.inputValue(), "尚未保存的手填值");
		assert.equal(attempts, 0);
		await page.getByRole("button", { name: "AI 自动解析" }).click();
		await page.getByText("解析服务暂不可用，可重试或继续手工填写。", { exact: true }).waitFor();
		await page.getByRole("button", { name: "重新解析" }).click();
		await page.getByText("当前：手填原值", { exact: true }).waitFor();
		assert.equal(await name.inputValue(), "尚未保存的手填值");
		await page.getByRole("button", { name: "忽略建议" }).click();
		assert.equal(await name.inputValue(), "尚未保存的手填值");
		await page.getByRole("button", { name: "重新解析" }).click();
		await page.getByRole("button", { name: "确认并填入草稿" }).click();
		assert.equal(await page.getByLabel("2. 材质").inputValue(), "mat-satin-label");
		assert.equal(await page.getByLabel("可见印字").inputValue(), "Sample OCR");
		assert.equal(await page.getByLabel(/可见图标/).inputValue(), "registered_mark");
		assert.ok(await publish.isDisabled());
		assert.equal((await (await worker.dispatchFetch(origin + path, { headers: adminHeaders })).json()).template.defaultMaterial, "手填原值");
		await page.getByLabel("可见印字").fill("人工核对后的印字");
		await page.getByRole("button", { name: "保存", exact: true }).click();
		await page.getByText("已保存空白标", { exact: true }).waitFor();
		assert.ok(await publish.isEnabled());
		await publish.click();
		await page.getByText("已发布，前端样式库可见", { exact: true }).waitFor();
		assert.equal(await page.getByRole("button", { name: "AI 自动解析" }).count(), 0);
		const detail = await worker.dispatchFetch(`${origin}/api/catalog/styles/${id}/detail`);
		assert.equal(detail.status, 200);
		assert.doesNotMatch(await detail.text(), /人工核对后的印字|registered_mark/);
	} finally {
		await page.close();
	}
});

test("首页选齐后三标同屏，整标、平移和标内元素各自写入正确坐标", async () => {
	const page = await newPage();
	try {
		await page.goto(`${origin}/styles`);
		await page.getByRole("button", { name: "自选模板", exact: true }).click();
		await page.getByRole("button", { name: /^选择主唛：/ }).first().click();
		await page.getByRole("button", { name: /^码标\s*未选择/ }).click();
		await page.getByRole("button", { name: /^选择码标：/ }).first().click();
		await page.getByRole("button", { name: /^洗水标\s*未选择/ }).click();
		await page.getByRole("button", { name: /^选择洗水标：/ }).first().click();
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
		assert.equal(original.viewport.panX, 0);
		assert.equal(original.viewport.panY, 0);
		assert.equal(await page.getByText("实物案例（空白标）").count(), 0);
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

		await page.getByRole("button", { name: "＋", exact: true }).click();
		const zoomed = await readUi(page, projectId);
		assert.ok(zoomed.viewport.zoom > edited.viewport.zoom);
		assert.equal(zoomed.viewport.panX, 0);
		assert.equal(zoomed.viewport.panY, 0);
		await page.getByRole("button", { name: "适应全部", exact: true }).click();
		const refit = await readUi(page, projectId);
		assert.equal(refit.viewport.panX, 0);
		assert.equal(refit.viewport.panY, 0);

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
		await page.getByRole("button", { name: /^选择洗水标：/ }).first().click();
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
	await worker.dispatchFetch(`${origin}/api/catalog`);
	const tplUrl = `${origin}/api/admin/templates/tpl-double-end-main-minimal`;
	const { template: original } = await (await worker.dispatchFetch(tplUrl, { headers: adminHeaders })).json();
	const overrideRes = await worker.dispatchFetch(tplUrl, {
		method: "PATCH",
		headers: { "Content-Type": "application/json", ...adminHeaders },
		body: JSON.stringify({
			defaultSize: "12×50mm",
			sewingSpec: {
				...original.sewingSpec,
				finishedWidthMm: 12,
				finishedHeightMm: 50,
				foldBackMm: 6,
				sizePresets: [{ label: "12×50", widthMm: 12, heightMm: 50 }],
			},
		}),
	});
	assert.equal(overrideRes.status, 400);
	const db = await worker.getD1Database("DB");
	const badSpec = {
		...original.sewingSpec,
		finishedWidthMm: 12,
		finishedHeightMm: 50,
		foldBackMm: 6,
		sizePresets: [{ label: "12×50", widthMm: 12, heightMm: 50 }],
	};
	const prevPreset = await db
		.prepare("SELECT id, display_size, item_params_json FROM parameter_presets WHERE template_id = ? AND is_default = 1")
		.bind("tpl-double-end-main-minimal")
		.first();
	await db
		.prepare("UPDATE product_templates SET default_size = ?, sewing_spec_json = ? WHERE id = ?")
		.bind("12×50mm", JSON.stringify(badSpec), "tpl-double-end-main-minimal")
		.run();
	if (prevPreset) {
		const prevParams = JSON.parse(prevPreset.item_params_json || "{}");
		await db
			.prepare("UPDATE parameter_presets SET display_size = ?, item_params_json = ? WHERE id = ?")
			.bind("12×50mm", JSON.stringify({ ...prevParams, finishedWidthMm: 12, finishedHeightMm: 50, foldBackMm: 6 }), prevPreset.id)
			.run();
	}
	const page = await newPage();
	try {
		const initial = await worker.dispatchFetch(`${origin}/api/projects/from-selection`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ items: ["tpl-double-end-main-minimal", "tpl-size-sport", "tpl-care-natural"]
				.map((styleId) => ({ styleId })) }),
		});
		assert.equal(initial.status, 201);
		const { project } = await initial.json();
		await page.goto(`${origin}/canvas?projectId=${project.id}`);
		await page.getByText("当前模板不能确认这件物料的正面可印区。", { exact: false }).waitFor();
		await page.getByRole("button", { name: "预览生产工单" }).click();
		await page.getByText("模板的正面可印区尚未确认，此件暂不可下载。").waitFor();
		assert.ok(await page.getByRole("button", { name: /^下载工厂稿 SVG：.*主唛/ }).isDisabled());
		assert.ok(await page.getByRole("button", { name: /^下载工厂稿 SVG：.*码标/ }).isEnabled());
		assert.ok(await page.getByRole("button", { name: /^下载工厂稿 SVG：.*洗/ }).isDisabled());
		await page.getByText("下载工厂稿 SVG 前，请在元素面板填写本洗标的实际成分。").waitFor();
		assert.deepEqual(pageErrors, []);
	} finally {
		await db
			.prepare("UPDATE product_templates SET default_size = ?, sewing_spec_json = ? WHERE id = ?")
			.bind(original.defaultSize, JSON.stringify(original.sewingSpec), "tpl-double-end-main-minimal")
			.run();
		if (prevPreset) {
			await db
				.prepare("UPDATE parameter_presets SET display_size = ?, item_params_json = ? WHERE id = ?")
				.bind(prevPreset.display_size, prevPreset.item_params_json, prevPreset.id)
				.run();
		}
		await page.close();
	}
});

test("洗标成分在提交时联动、按件等待保存，产地可编辑及进入工厂 SVG", { timeout: 45_000 }, async () => {
	const created = await worker.dispatchFetch(`${origin}/api/projects/from-selection`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ items: ["tpl-single-end-main-street", "tpl-size-sport", "tpl-care-natural"]
			.map((styleId) => ({ styleId })) }),
	});
	assert.equal(created.status, 201);
	const { project } = await created.json();
	const projectUrl = `${origin}/api/projects/${project.id}`;
	const read = async () => (await (await worker.dispatchFetch(projectUrl)).json()).items;
	const initial = await read();
	const wash = initial[2];
	let reached;
	let release;
	const waitForCarePatch = new Promise((resolve) => { reached = resolve; });
	const holdCarePatch = new Promise((resolve) => { release = resolve; });
	const page = await newPage(async (request) => {
		if (request.method() === "PATCH" && request.url().endsWith(`/items/${wash.id}/content`) &&
			request.postDataJSON().content.composition === "１００％棉") {
			reached();
			await holdCarePatch;
		}
	});
	const careSaved = (predicate) => page.waitForResponse((response) =>
		response.request().method() === "PATCH" && response.url().endsWith(`/items/${wash.id}/content`) &&
		predicate(response.request().postDataJSON().content));
	const originButton = page.getByRole("button", { name: "插入产地文字：Made In China" });
	try {
		await page.goto(`${origin}/canvas?projectId=${project.id}`);
		await page.getByRole("button", { name: /^主唛.*街/ }).waitFor();
		assert.equal(await originButton.count(), 0);
		assert.equal(await page.getByRole("textbox", { name: "洗标成分" }).count(), 0);
		await page.getByRole("button", { name: /^洗水标.*自然纤维/ }).click();
		await page.getByRole("button", { name: "预览生产工单" }).click();
		const washSvg = page.getByRole("button", { name: /^下载工厂稿 SVG：.*洗/ });
		const sizeSvg = page.getByRole("button", { name: /^下载工厂稿 SVG：.*码标/ });
		assert.ok(await washSvg.isDisabled());
		const input = page.getByRole("textbox", { name: "洗标成分", exact: true });
		assert.equal(await input.inputValue(), "");
		await input.fill("１００％棉");
		assert.equal((await read())[2].content.composition, "");
		assert.equal(await page.getByText("自动匹配：纯棉。", { exact: false }).count(), 0);
		const applied = careSaved((c) => c.careRecommendationMode === "automatic");
		await input.press("Enter");
		await waitForCarePatch;
		assert.ok(await washSvg.isDisabled());
		assert.ok(await sizeSvg.isEnabled());
		assert.ok(await page.getByRole("button", { name: "提交人工确认" }).isDisabled());
		release();
		assert.equal((await applied).status(), 200);
		await page.getByText("自动匹配：纯棉。", { exact: false }).waitFor();
		const cotton = (await read())[2].content;
		assert.equal(cotton.composition, "１００％棉");
		assert.ok(cotton.careSymbols.includes("wash_40"));
		assert.match(cotton.careTextZh, /40℃/);
		const surface = page.getByRole("application", { name: "毫米画板" });
		assert.equal(await surface.locator('[data-canvas-element^="text:"]').count(), 0);
		const careText = surface.locator('[data-canvas-active] [data-canvas-element="careTextZh"]');
		await careText.dblclick();
		const careInput = careText.locator("textarea");
		const modified = careSaved((c) => c.careTextZh === "工厂指定冷水手洗");
		await careInput.fill("工厂指定冷水手洗");
		await careInput.press("Escape");
		assert.equal((await modified).status(), 200);
		await input.fill("棉80% · 涤纶20% · 氨纶1%");
		const unknown = careSaved((c) => c.composition.includes("氨纶"));
		await input.press("Tab");
		assert.equal((await unknown).status(), 200);
		assert.equal((await read())[2].content.careTextZh, "工厂指定冷水手洗");

		const composition = surface.locator('[data-canvas-active] [data-canvas-element="composition"]');
		await composition.dblclick();
		const canvasInput = composition.getByRole("textbox", { name: "画布洗标成分" });
		await canvasInput.fill("100% 亚麻");
		page.once("dialog", async (dialog) => {
			assert.match(dialog.message(), /已手动修改/);
			await dialog.dismiss();
		});
		const declined = careSaved((c) => c.composition === "100% 亚麻");
		await canvasInput.press("Enter");
		assert.equal((await declined).status(), 200);
		assert.equal((await read())[2].content.careTextZh, "工厂指定冷水手洗");
		await input.fill("100% linen");
		page.once("dialog", (dialog) => dialog.accept());
		const accepted = careSaved((c) => c.composition === "100% linen");
		await input.press("Tab");
		assert.equal((await accepted).status(), 200);
		await page.getByText("自动匹配：纯亚麻。", { exact: false }).waitFor();

		const inserted = careSaved((c) => Object.values(c.textSlotText ?? {}).includes("Made In China"));
		await originButton.click();
		const originRequest = (await inserted).request().postDataJSON().content;
		const [slotId] = originRequest.textSlotIds;
		const key = `text:${slotId}`;
		const layer = surface.locator(`[data-canvas-element="${key}"]`);
		await layer.getByText("Made In China").waitFor();
		assert.deepEqual(originRequest.presetIconSlotIds ?? [], []);
		const originalSvgEvent = page.waitForEvent("download");
		await washSvg.click();
		const originalSvg = await readFile(await (await originalSvgEvent).path(), "utf8");
		assert.match(originalSvg, />Made In China<\/tspan>/);
		await layer.scrollIntoViewIfNeeded();
		const moved = careSaved((c) => c.canvasElements?.[key]?.yMm !== originRequest.canvasElements[key].yMm);
		await drag(page, layer, 0, 8);
		const movedRect = (await moved).request().postDataJSON().content.canvasElements[key];
		const resized = careSaved((c) => c.canvasElements?.[key]?.widthMm !== movedRect.widthMm);
		await drag(page, layer.locator("[data-resize-handle]").last(), -6, 6, -1.5);
		assert.equal((await resized).status(), 200);
		await layer.dblclick();
		const edited = careSaved((c) => c.textSlotText?.[slotId] === "Made in PRC");
		await layer.locator("input").fill("Made in PRC");
		await layer.locator("input").press("Escape");
		assert.equal((await edited).status(), 200);
		const svgEvent = page.waitForEvent("download");
		await washSvg.click();
		const svg = await readFile(await (await svgEvent).path(), "utf8");
		assert.match(svg, />Made in PRC<\/tspan>/);
		assert.match(svg, new RegExp(`data-element="${key}"`));
		const deleted = careSaved((c) => !c.textSlotIds?.includes(slotId));
		await page.getByRole("button", { name: /文字.*Made in PRC/ })
			.getByRole("button", { name: "删除", exact: true }).click();
		assert.equal((await deleted).status(), 200);
		const after = await read();
		assert.deepEqual(after[2].params, wash.params);
		assert.deepEqual(after.slice(0, 2).map((item) => item.params), initial.slice(0, 2).map((item) => item.params));
		assert.equal(after[2].content.textSlotText?.[slotId], undefined);
		assert.deepEqual(pageErrors, []);
	} finally {
		release();
		await page.close();
	}
});

test("快捷符号、独立图标、预设与正文共用同张洗标纠错", async () => {
	const created = await worker.dispatchFetch(`${origin}/api/projects/from-detail`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ sourceStyleId: "tpl-care-natural" }),
	});
	assert.equal(created.status, 201);
	const { project, firstItem } = await created.json();
	const itemPath = `${origin}/api/projects/${project.id}/items/${firstItem.id}`;
	const initial = await worker.dispatchFetch(`${itemPath}/content`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ content: {
			composition: "100% 亚麻", careTextZh: "悬挂晾干", careSymbols: ["wash_30", "line_dry"],
		} }),
	});
	assert.equal(initial.status, 200);
	const page = await newPage();
	const save = (predicate) => page.waitForResponse((response) =>
		response.request().method() === "PATCH" && response.url() === `${itemPath}/content` &&
		predicate(response.request().postDataJSON().content));
	const getTumbleButtons = () => page.locator('button[title="不可滚筒烘干"]');
	try {
		await page.goto(`${origin}/canvas?projectId=${project.id}`);
		const addGroup = save((c) => c.careSymbols.includes("no_tumble"));
		await getTumbleButtons().first().click();
		assert.ok((await addGroup).request().postDataJSON().content.careSymbols.includes("line_dry"));
		await getTumbleButtons().last().click();
		await page.getByRole("alert").getByText(/不可滚筒烘干.*重复/).waitFor();
		const removed = save((c) => !c.careSymbols.includes("no_tumble"));
		await getTumbleButtons().first().click();
		assert.equal((await removed).status(), 200);
		const inserted = save((c) => Object.values(c.presetIconBySlot ?? {}).includes("care_no_tumble"));
		await getTumbleButtons().last().click();
		assert.equal((await inserted).status(), 200);

		const input = page.getByRole("textbox", { name: "洗标成分", exact: true });
		await input.fill("100% 棉");
		const savedComposition = save((c) => c.composition === "100% 棉");
		await input.press("Enter");
		const attempted = (await savedComposition).request().postDataJSON().content;
		assert.ok(!attempted.careSymbols.includes("tumble_low"));
		assert.equal(attempted.careTextZh, "悬挂晾干");
		await page.getByRole("alert").getByText(/不可滚筒烘干.*符号组「低温烘干」冲突/).waitFor();
		await page.getByRole("alert").getByText(/不可滚筒烘干.*说明「低温滚筒烘干」冲突/).waitFor();
		await page.getByRole("button", { name: "纯棉", exact: true }).click();
		await page.getByRole("alert").getByText(/不可滚筒烘干.*符号组「低温烘干」冲突/).waitFor();

		const careText = page.locator('[data-canvas-active] [data-canvas-element="careTextZh"]');
		await careText.dblclick();
		const text = careText.locator("textarea");
		const literal = "低温滚筒烘干";
		const savedText = save((c) => c.careTextZh === literal);
		await text.fill(literal);
		await text.press("Escape");
		assert.equal((await savedText).status(), 200);
		await page.getByRole("button", { name: "预览生产工单" }).click();
		assert.ok(await page.getByRole("button", { name: /^下载工厂稿 SVG：.*洗/ }).isDisabled());
		await page.getByText("本洗标需先修正以下护理内容，再下载 SVG 或提交新工单：").waitFor();
		assert.equal((await worker.dispatchFetch(`${itemPath}/artwork.svg`)).status, 422);
		await careText.dblclick();
		const corrected = save((c) => c.careTextZh === "不可滚筒烘干；悬挂晾干");
		await text.fill("不可滚筒烘干；悬挂晾干");
		await text.press("Escape");
		assert.equal((await corrected).status(), 200);
		assert.equal((await worker.dispatchFetch(`${itemPath}/artwork.svg`)).status, 200);
		assert.deepEqual(pageErrors, []);
	} finally {
		await page.close();
	}
});

test("快速配置单标（100件+暗底+副标+上传图+自由文字+改底色）全链路前后端数据对齐", { timeout: 45_000 }, async () => {
	const png1x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=", "base64");
	const page = await newPage();
	try {
		await page.goto(`${origin}/configure`);
		await page.getByLabel("品牌名").fill("CANVAS AUDIT");
		await page.getByLabel("副标 / 产地（可选）").fill("EST. 2026");
		await page.getByRole("button", { name: "衬线轻奢" }).click();
		await page.locator('button[title="炭黑暗金"]').click();
		await page.getByRole("button", { name: /^100 pcs/ }).click();
		const configureTotalEl = page.locator("[data-configure-total]");
		await configureTotalEl.waitFor();
		const configureTotalText = (await configureTotalEl.textContent())?.trim();
		assert.ok(configureTotalText && /^\$\d+\.\d{2}$/.test(configureTotalText), `expected USD total on /configure, got ${configureTotalText}`);
		await page.getByRole("button", { name: "保存并进入设计稿确认 →" }).click();
		await page.waitForURL(/\/canvas\?projectId=/);
		const projectId = new URL(page.url()).searchParams.get("projectId");
		const surface = page.getByRole("application", { name: "毫米画板" });
		const active = surface.locator("[data-canvas-active]");
		await active.waitFor();
		const initialUi = await readUi(page, projectId);
		assert.equal(initialUi.viewport.panX, 0);
		assert.equal(initialUi.viewport.panY, 0);
		assert.ok(initialUi.viewport.zoom > 1.55, `expected single-label zoom > 1.55, got ${initialUi.viewport.zoom}`);

		assert.match(await active.textContent(), /CANVAS AUDIT/);
		assert.match(await active.textContent(), /EST\. 2026/);
		const initBg = await active.evaluate((el) => getComputedStyle(el).backgroundColor);
		assert.equal(initBg, "rgb(26, 26, 26)");
		await page.getByText(configureTotalText, { exact: false }).first().waitFor();

		const submitBtn = page.getByRole("button", { name: "提交人工确认" });
		await submitBtn.waitFor();
		assert.equal(await submitBtn.isDisabled(), false, "100 pcs tier from /configure must not be blocked by below_moq");

		const logoEl = active.locator('[data-canvas-element="logoText"]');
		await logoEl.click();
		const toolbar = page.locator("[data-text-style-toolbar]");
		await toolbar.waitFor();
		const inScaledTransform = await toolbar.evaluate((el) => {
			let cur = el.parentElement;
			while (cur) {
				const t = getComputedStyle(cur).transform;
				if (t && t !== "none" && !t.startsWith("matrix(1, 0, 0, 1,")) return true;
				cur = cur.parentElement;
			}
			return false;
		});
		assert.equal(inScaledTransform, false, "text style toolbar must render outside CSS scale transform");
		const toolbarBox = await toolbar.boundingBox();
		const surfaceBox = await surface.boundingBox();
		assert.ok(toolbarBox && surfaceBox && toolbarBox.y + toolbarBox.height <= surfaceBox.y + 1,
			`text style toolbar must dock above canvas rulers (toolbar bottom=${toolbarBox ? toolbarBox.y + toolbarBox.height : "null"}, surface top=${surfaceBox?.y})`);

		const styleSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			res.request().postDataJSON().content.textStyles?.logoText?.color?.toLowerCase() === "#fbfaf6");
		await toolbar.locator('button[title="纸白"]').click();
		assert.equal((await styleSaved).status(), 200);

		const textAdded = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			Array.isArray(res.request().postDataJSON().content.textSlotIds) &&
			res.request().postDataJSON().content.textSlotIds.length >= 2);
		await page.getByRole("button", { name: "添加文字", exact: true }).click();
		const addedPayload = (await textAdded).request().postDataJSON().content;
		const newSlotId = addedPayload.textSlotIds.find((id) => id !== "subtitle");
		assert.ok(newSlotId);
		assert.equal(addedPayload.canvasElements[`text:${newSlotId}`].fitText, true);

		const freeEl = active.locator(`[data-canvas-element="text:${newSlotId}"]`);
		const freeBox = await freeEl.boundingBox();
		const logoBox = await logoEl.boundingBox();
		assert.ok(freeBox && freeBox.height >= 15, `expected free text slot >= 15px tall, got ${freeBox?.height}`);
		assert.ok(logoBox, "expected logoText bounding box");
		const overlapsLogo =
			freeBox.x < logoBox.x + logoBox.width - 1 &&
			freeBox.x + freeBox.width > logoBox.x + 1 &&
			freeBox.y < logoBox.y + logoBox.height - 1 &&
			freeBox.y + freeBox.height > logoBox.y + 1;
		assert.equal(overlapsLogo, false, `free text slot should not overlap logoText (free=${JSON.stringify(freeBox)}, logo=${JSON.stringify(logoBox)})`);

		const textEdited = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			res.request().postDataJSON().content.textSlotText?.[newSlotId] === "100% ORGANIC");
		await freeEl.dblclick();
		await freeEl.locator("input").fill("100% ORGANIC");
		await freeEl.locator("input").press("Escape");
		assert.equal((await textEdited).status(), 200);

		await freeEl.click();
		assert.match(await toolbar.textContent(), /自由文字/);
		const freeBoldSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			res.request().postDataJSON().content.textSlotStyles?.[newSlotId]?.bold === true);
		await toolbar.locator('button[title="加粗"]').click();
		assert.equal((await freeBoldSaved).status(), 200);
		const freeColorSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			res.request().postDataJSON().content.textSlotStyles?.[newSlotId]?.color?.toLowerCase() === "#a24f3f");
		await toolbar.locator('button[title="砖红"]').click();
		const colorPayload = (await freeColorSaved).request().postDataJSON().content;
		const beforeNudgeY = colorPayload.canvasElements[`text:${newSlotId}`].yMm;
		const nudgedSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			res.request().postDataJSON().content.canvasElements?.[`text:${newSlotId}`]?.yMm === Math.round((beforeNudgeY + 0.5) * 10) / 10);
		await page.keyboard.press("ArrowDown");
		assert.equal((await nudgedSaved).status(), 200);

		const tempAdded = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			(res.request().postDataJSON().content.textSlotIds?.length ?? 0) >= 3);
		await page.getByRole("button", { name: "添加文字", exact: true }).click();
		const tempIds = (await tempAdded).request().postDataJSON().content.textSlotIds;
		const tempSlotId = tempIds.find((id) => id !== "subtitle" && id !== newSlotId);
		assert.ok(tempSlotId);
		const tempDeleted = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			!res.request().postDataJSON().content.textSlotIds?.includes(tempSlotId));
		await page.keyboard.press("Delete");
		assert.equal((await tempDeleted).status(), 200);

		const uploadRes = page.waitForResponse((res) =>
			res.request().method() === "POST" && res.url().includes("/param-images/"));
		await page.locator('input[aria-label="上传主 Logo 图片"]').setInputFiles({
			name: "brand-logo.png", mimeType: "image/png", buffer: png1x1,
		});
		assert.equal((await uploadRes).status(), 200);
		await active.locator('[data-canvas-element="logoImage"] img').waitFor();

		const colorSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			res.request().postDataJSON().content.canvasVisual?.baseColor?.toLowerCase() === "#536457");
		await page.getByRole("button", { name: /^底色：.*苔绿/ }).click();
		assert.equal((await colorSaved).status(), 200);

		await page.reload({ waitUntil: "domcontentloaded" });
		await active.locator('[data-canvas-element="logoImage"] img').waitFor();
		assert.match(await active.textContent(), /CANVAS AUDIT/);
		assert.match(await active.textContent(), /EST\. 2026/);
		assert.match(await active.textContent(), /100% ORGANIC/);
		assert.equal(await active.evaluate((el) => getComputedStyle(el).backgroundColor), "rgb(83, 100, 87)");

		const submitRes = page.waitForResponse((res) =>
			res.request().method() === "POST" && res.url().endsWith(`/projects/${projectId}/submit`));
		await page.getByRole("button", { name: "提交人工确认" }).click();
		const contactForm = page.locator("[data-canvas-contact-form]");
		if (await contactForm.isVisible().catch(() => false)) {
			await contactForm.getByLabel("联系人").fill("林设计师");
			await contactForm.getByLabel("联系方式").fill("wechat-lin");
			await contactForm.getByRole("button", { name: "确认并提交" }).click();
		}
		assert.equal((await submitRes).status(), 200);
		await page.getByText("已锁定报价", { exact: false }).first().waitFor();

		const bundleRes = await worker.dispatchFetch(`${origin}/api/projects/${projectId}`);
		assert.equal(bundleRes.status, 200);
		const bundle = await bundleRes.json();
		const itemId = bundle.items[0].id;
		const svgRes = await worker.dispatchFetch(`${origin}/api/projects/${projectId}/items/${itemId}/artwork.svg`);
		assert.equal(svgRes.status, 200);
		const svg = await svgRes.text();
		assert.match(svg, /width="50mm" height="18mm"/);
		assert.match(svg, /CANVAS AUDIT/);
		assert.match(svg, /EST\. 2026/);
		assert.match(svg, /100% ORGANIC/);
		assert.match(svg, /data:image\/png;base64,/);
		assert.match(svg, /#536457/i);
		assert.match(svg, new RegExp(`data-element="text:${newSlotId}"[^>]*>[\\s\\S]*?font-weight="700"[\\s\\S]*?fill="#FBFAF6"`, "i"));

		const exportRes = await worker.dispatchFetch(`${origin}/api/projects/${projectId}/export`);
		assert.equal(exportRes.status, 200);
		const exported = await exportRes.json();
		assert.equal(exported.quote.status, "locked");
		assert.equal(exported.items[0].content.textSlotText[newSlotId], "100% ORGANIC");
		assert.ok(exported.workOrders.materials[0].contentSummary.some((s) => s.includes("100% ORGANIC")));
		assert.ok(exported.workOrders.materials[0].contentSummary.some((s) => s.includes("brand-logo.png")));

		await page.goto(`${origin}/proof/${projectId}`);
		await page.getByText("待确认", { exact: true }).first().waitFor();
		await page.locator("article img").first().waitFor();
		const proofMainText = await page.locator("main").textContent();
		assert.ok(proofMainText.includes(configureTotalText), `expected proof page total to match /configure (${configureTotalText})`);
		const proofText = await page.locator("article").first().textContent();
		assert.match(proofText, /CANVAS AUDIT/);
		assert.match(proofText, /EST\. 2026/);
		assert.match(proofText, /100% ORGANIC/);
		assert.deepEqual(pageErrors, []);
	} finally {
		await page.close();
	}
});

test("套装与洗标场景：竖标比例、三件套比例、确认单对齐与复购保留", { timeout: 45_000 }, async () => {
	const page = await newPage();
	try {
		const matsRes = await worker.dispatchFetch(`${origin}/api/catalog/materials`);
		assert.equal(matsRes.status, 200);
		const matsPayload = await matsRes.json();
		assert.ok(matsPayload.materials.length >= 4, `expected >= 4 published materials, got ${matsPayload.materials.length}`);
		for (const m of matsPayload.materials) {
			assert.ok(m.imageAssetKey?.startsWith("/materials/"), `expected material ${m.id} to have /materials/ key, got ${m.imageAssetKey}`);
		}

		await page.goto(`${origin}/configure`);
		const texStatus = await page.evaluate(async (url) => (await fetch(url)).status, matsPayload.materials[0].imageAssetKey);
		assert.equal(texStatus, 200, `expected texture ${matsPayload.materials[0].imageAssetKey} HTTP 200`);

		await page.getByRole("button", { name: "洗水标 / 侧缝" }).click();
		await page.getByLabel("品牌名").fill("STUDIO K");
		await page.getByLabel("副标 / 产地（可选）").fill("EST. 2026");
		await page.getByRole("button", { name: "衬线轻奢" }).click();
		await page.getByLabel("加细边框").check();
		await page.locator('button[title="砖红奶白"]').click();

		const cfgTex = page.locator("[data-configure-material-texture]");
		await cfgTex.waitFor();
		assert.match((await cfgTex.getAttribute("data-texture-url")) ?? "", /^\/materials\//);
		const physCareText = await page.locator("aside").textContent();
		assert.doesNotMatch(physCareText ?? "", /30° ·/);
		const physIcons = page.locator("[data-configure-care-symbols] svg");
		assert.equal(await physIcons.count(), 3);
		const physBoxes = await physIcons.evaluateAll((els) => els.map((el) => {
			const r = el.getBoundingClientRect();
			return { x: r.x, y: r.y, w: r.width, h: r.height };
		}));
		for (let i = 1; i < physBoxes.length; i += 1) {
			assert.ok(Math.abs(physBoxes[i].y - physBoxes[0].y) <= 2, `care icon ${i} not horizontally aligned: ${JSON.stringify(physBoxes)}`);
			assert.ok(physBoxes[i].x > physBoxes[i - 1].x, `care icon ${i} not ordered left-to-right: ${JSON.stringify(physBoxes)}`);
		}

		await page.getByRole("button", { name: "规格线稿" }).click();
		const schematic = page.locator("[data-configure-schematic]");
		await schematic.waitFor();
		const schematicText = (await schematic.textContent()) ?? "";
		for (const expected of ["STUDIO K", "EST. 2026", "100% 棉", "30°C 轻柔机洗", "60 mm"]) {
			assert.ok(schematicText.includes(expected), `expected schematic SVG to include "${expected}", got "${schematicText}"`);
		}
		assert.equal(await schematic.locator("[data-schematic-frame]").count(), 1);
		const schematicIcons = schematic.locator("[data-schematic-care-symbol]");
		assert.equal(await schematicIcons.count(), 3);
		const schBoxes = await schematicIcons.evaluateAll((els) => els.map((el) => {
			const r = el.getBoundingClientRect();
			return { attrY: Number(el.getAttribute("y")), x: r.x, cy: r.y + r.height / 2 };
		}));
		for (let i = 1; i < schBoxes.length; i += 1) {
			assert.equal(schBoxes[i].attrY, schBoxes[0].attrY, `schematic care icon ${i} y attribute mismatch: ${JSON.stringify(schBoxes)}`);
			assert.ok(Math.abs(schBoxes[i].cy - schBoxes[0].cy) <= 2, `schematic care icon ${i} not centered horizontally: ${JSON.stringify(schBoxes)}`);
			assert.ok(schBoxes[i].x > schBoxes[i - 1].x, `schematic care icon ${i} not left-to-right: ${JSON.stringify(schBoxes)}`);
		}

		await page.getByRole("button", { name: /^100 pcs/ }).click();
		await page.getByRole("button", { name: "保存并进入设计稿确认 →" }).click();
		await page.waitForURL(/\/canvas\?projectId=/);
		const careProjectId = new URL(page.url()).searchParams.get("projectId");
		const careItem = page.locator("[data-canvas-active]");
		await careItem.waitFor();
		const canvasTex = careItem.locator("[data-canvas-material-texture]");
		await canvasTex.waitFor();
		assert.match((await canvasTex.getAttribute("data-texture-url")) ?? "", /^\/materials\//);
		const careCanvasText = (await careItem.textContent()) ?? "";
		assert.match(careCanvasText, /STUDIO K/);
		assert.match(careCanvasText, /EST\. 2026/);
		assert.doesNotMatch(careCanvasText, /M \/ L \/ XL/);
		assert.equal(await careItem.locator("[data-canvas-border-frame]").count(), 1);
		const borderToggle = page.getByRole("button", { name: "细边框", exact: true });
		const borderOffSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			res.request().postDataJSON().content.canvasVisual?.borderFrame === false);
		await borderToggle.click();
		assert.equal((await borderOffSaved).status(), 200);
		assert.equal(await careItem.locator("[data-canvas-border-frame]").count(), 0);
		const borderOnSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			res.request().postDataJSON().content.canvasVisual?.borderFrame === true);
		await borderToggle.click();
		assert.equal((await borderOnSaved).status(), 200);
		assert.equal(await careItem.locator("[data-canvas-border-frame]").count(), 1);

		const careBox = await careItem.boundingBox();
		assert.ok(careBox && careBox.height > careBox.width * 2, `expected portrait care label, got ${careBox?.width}x${careBox?.height}`);
		const careSubmit = page.getByRole("button", { name: "提交人工确认" });
		assert.equal(await careSubmit.isDisabled(), false);
		await careSubmit.click();
		const careContactForm = page.locator("[data-canvas-contact-form]");
		if (await careContactForm.isVisible().catch(() => false)) {
			await careContactForm.getByLabel("联系人").fill("洗标测试员");
			await careContactForm.getByLabel("联系方式").fill("care@test.local");
			await careContactForm.getByRole("button", { name: "确认并提交" }).click();
		}
		await page.getByText("已锁定报价", { exact: false }).first().waitFor();

		const careBundle = await (await worker.dispatchFetch(`${origin}/api/projects/${careProjectId}`)).json();
		const careItemId = careBundle.items[0].id;
		const careSvgRes = await worker.dispatchFetch(`${origin}/api/projects/${careProjectId}/items/${careItemId}/artwork.svg`);
		assert.equal(careSvgRes.status, 200);
		const careSvg = await careSvgRes.text();
		assert.match(careSvg, /data-element="borderFrame"/);
		assert.match(careSvg, /STUDIO K/);

		await page.goto(`${origin}/proof/${careProjectId}`);
		await page.locator("[data-proof-material-texture]").first().waitFor();
		assert.equal(await page.locator("[data-proof-border-frame]").count(), 1);
		const proofCareIcons = page.locator("[data-proof-care-symbols] svg");
		assert.equal(await proofCareIcons.count(), 3);
		const proofBoxes = await proofCareIcons.evaluateAll((els) => els.map((el) => {
			const r = el.getBoundingClientRect();
			return { x: r.x, y: r.y };
		}));
		for (let i = 1; i < proofBoxes.length; i += 1) {
			assert.ok(Math.abs(proofBoxes[i].y - proofBoxes[0].y) <= 2, `proof care icon ${i} wrapped instead of single row: ${JSON.stringify(proofBoxes)}`);
			assert.ok(proofBoxes[i].x > proofBoxes[i - 1].x, `proof care icon ${i} not left-to-right: ${JSON.stringify(proofBoxes)}`);
		}
		const careProof = await page.locator("article").first().textContent();
		assert.match(careProof, /STUDIO K/);
		assert.match(careProof, /EST\. 2026/);
		assert.match(careProof, /100% 棉/);
		assert.doesNotMatch(careProof, /YOUR BRAND/);

		await page.goto(`${origin}/styles`);
		const swatchTex = page.locator("[data-swatch-material-texture]").first();
		await swatchTex.waitFor();
		assert.match((await swatchTex.getAttribute("data-texture-url")) ?? "", /^\/materials\//);

		await page.goto(`${origin}/products/street-three-piece?kind=suite&brand=RATIO%20SUITE`);
		await page.getByRole("button", { name: "用此套装进入多物料画板" }).click();
		await page.waitForURL(/\/canvas\?projectId=/);
		const suiteId = new URL(page.url()).searchParams.get("projectId");
		const surface = page.getByRole("application", { name: "毫米画板" });
		await surface.locator("[data-canvas-item]").nth(2).waitFor();
		const suiteBundle = await (await worker.dispatchFetch(`${origin}/api/projects/${suiteId}`)).json();
		const items = await surface.locator("[data-canvas-item]").all();
		assert.equal(items.length, suiteBundle.items.length);
		for (let i = 0; i < items.length; i += 1) {
			const box = await items[i].boundingBox();
			const expectedRatio = suiteBundle.items[i].params.finishedWidthMm / suiteBundle.items[i].params.finishedHeightMm;
			const actualRatio = box.width / box.height;
			assert.ok(Math.abs(actualRatio - expectedRatio) < 0.05,
				`item ${suiteBundle.items[i].name} ratio mismatch: actual=${actualRatio.toFixed(3)} expected=${expectedRatio.toFixed(3)}`);
		}

		const mainSurfaceBox = await surface.boundingBox();
		await page.getByRole("button", { name: /^洗水标/ }).click();
		const careSurfaceBox = await surface.boundingBox();
		assert.ok(mainSurfaceBox && careSurfaceBox && careSurfaceBox.height <= mainSurfaceBox.height + 60,
			`switching to care label must not stretch canvas (main=${mainSurfaceBox?.height}, care=${careSurfaceBox?.height})`);
		const careSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			res.request().postDataJSON().content.composition?.includes("100% 棉"));
		await page.getByRole("button", { name: "纯棉", exact: true }).click();
		assert.equal((await careSaved).status(), 200);

		await page.getByRole("button", { name: /^码标/ }).click();
		const sizeEl = surface.locator('[data-canvas-active] [data-canvas-element="sizeLabel"]');
		const sizeSpanMetrics = await sizeEl.locator("span").first().evaluate((el) => ({
			scrollWidth: el.scrollWidth,
			clientWidth: el.clientWidth,
			text: el.textContent,
		}));
		assert.ok(sizeSpanMetrics.scrollWidth <= sizeSpanMetrics.clientWidth + 2,
			`sizeLabel should auto-fit without clipping: ${JSON.stringify(sizeSpanMetrics)}`);
		const sizeSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			res.request().postDataJSON().content.sizeLabel === "XL");
		await sizeEl.dblclick();
		await sizeEl.locator("input").fill("XL");
		await sizeEl.locator("input").press("Escape");
		assert.equal((await sizeSaved).status(), 200);

		const suiteSubmit = page.getByRole("button", { name: "提交人工确认" });
		assert.equal(await suiteSubmit.isDisabled(), false);
		const submitDone = page.waitForResponse((res) =>
			res.request().method() === "POST" && res.url().endsWith(`/projects/${suiteId}/submit`));
		await suiteSubmit.click();
		const suiteContactForm = page.locator("[data-canvas-contact-form]");
		if (await suiteContactForm.isVisible().catch(() => false)) {
			await suiteContactForm.getByLabel("联系人").fill("陈品牌");
			await suiteContactForm.getByLabel("联系方式").fill("chen@brand.test");
			await suiteContactForm.getByRole("button", { name: "确认并提交" }).click();
		}
		assert.equal((await submitDone).status(), 200);

		await page.goto(`${origin}/proof/${suiteId}`);
		await page.locator("article").nth(2).waitFor();
		const allProof = await page.locator("main").textContent();
		assert.match(allProof, /RATIO SUITE/);
		assert.match(allProof, /XL/);
		assert.match(allProof, /面料：100% 棉/);
		assert.doesNotMatch(allProof, /YOUR BRAND/);

		await page.goto(`${origin}/projects`);
		await page.getByText("街头三件套", { exact: false }).first().waitFor();
		const suiteRow = page.locator("li", { hasText: "街头三件套" }).first();
		assert.match(await suiteRow.textContent(), /RATIO SUITE/);
		const copyRes = page.waitForResponse((res) =>
			res.request().method() === "POST" && res.url().endsWith(`/projects/${suiteId}/copy`));
		await suiteRow.getByRole("button", { name: /复制/ }).click();
		const copied = await (await copyRes).json();
		const copiedCare = copied.items.find((i) => i.materialType === "single_end_care_label");
		assert.equal(copiedCare.content.composition, "面料：100% 棉");
		const copiedSize = copied.items.find((i) => i.materialType === "single_end_size_label");
		assert.equal(copiedSize.content.sizeLabel, "XL");
		await page.waitForURL(new RegExp(`/canvas\\?projectId=${copied.project.id}`));
		await page.locator("[data-canvas-active]").waitFor();
		const copySubmitBtn = page.getByRole("button", { name: "提交人工确认" });
		await copySubmitBtn.waitFor();
		assert.equal(await copySubmitBtn.isDisabled(), false, "duplicated project with unchanged specs must be ready to submit immediately");
		assert.deepEqual(pageErrors, []);
	} finally {
		await page.close();
	}
});

test("browser: standalone size label, opt-in suite companions, canvas undo/redo/center, and proof order mode + note persist", { timeout: 45_000 }, async () => {
	const page = await newPage();
	const pageErrors = [];
	page.on("pageerror", (err) => pageErrors.push(err.message));
	try {
		// 1. Standalone size label ("只要码标")
		await page.goto(`${origin}/configure`);
		await page.getByRole("button", { name: "码标 / 领口·侧缝" }).click();
		await page.locator("[data-configure-size-picker]").getByRole("button", { name: "XL", exact: true }).click();
		assert.equal((await page.locator("[data-configure-size-preview]").textContent())?.trim(), "XL");
		await page.getByRole("button", { name: "规格线稿" }).click();
		assert.equal((await page.locator("[data-schematic-size-label]").textContent())?.trim(), "XL");
		await page.getByRole("button", { name: "保存并进入设计稿确认 →" }).click();
		await page.waitForURL(/\/canvas\?projectId=/);
		const sizeProjectId = new URL(page.url()).searchParams.get("projectId");
		const sizeItem = page.locator("[data-canvas-active]");
		await sizeItem.waitFor();
		const sizeBundle = await (await worker.dispatchFetch(`${origin}/api/projects/${sizeProjectId}`)).json();
		assert.equal(sizeBundle.items.length, 1);
		assert.equal(sizeBundle.items[0].materialType, "single_end_size_label");
		assert.equal(sizeBundle.items[0].content.sizeLabel, "XL");
		const sizeBox = await sizeItem.boundingBox();
		assert.ok(sizeBox && sizeBox.height > sizeBox.width, `expected portrait size label, got ${sizeBox?.width}x${sizeBox?.height}`);

		// 2. Main label + opt-in suite companions ("一套进画板")
		await page.goto(`${origin}/configure`);
		await page.getByRole("button", { name: "T恤 / 卫衣" }).click();
		await page.getByLabel("品牌名").fill("NORTH LOOM");
		await page.locator("[data-configure-include-suite]").check();
		await page.locator("[data-configure-size-picker]").getByRole("button", { name: "L", exact: true }).click();
		await page.getByRole("button", { name: "保存并进入设计稿确认 →" }).click();
		await page.waitForURL(/\/canvas\?projectId=/);
		const suiteId = new URL(page.url()).searchParams.get("projectId");
		await page.locator("[data-canvas-item]").nth(2).waitFor();
		const suiteBundle = await (await worker.dispatchFetch(`${origin}/api/projects/${suiteId}`)).json();
		assert.equal(suiteBundle.items.length, 3);
		assert.equal(suiteBundle.items[0].content.brandName, "NORTH LOOM");
		assert.equal(suiteBundle.items[1].materialType, "single_end_size_label");
		assert.equal(suiteBundle.items[1].content.sizeLabel, "L");
		assert.equal(suiteBundle.items[2].materialType, "single_end_care_label");
		assert.equal(suiteBundle.items[2].content.brandName, "NORTH LOOM");

		// 3. Canvas center + undo + redo toolbar actions
		const logoEl = page.locator('[data-canvas-active] [data-canvas-element="logoText"]');
		await logoEl.click();
		const centerSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			Boolean(res.request().postDataJSON().content.canvasElements?.logoText));
		await page.getByRole("button", { name: "水平居中", exact: true }).click();
		assert.equal((await centerSaved).status(), 200);
		const undoBtn = page.getByRole("button", { name: "撤销", exact: true });
		const redoBtn = page.getByRole("button", { name: "重做", exact: true });
		assert.equal(await undoBtn.isDisabled(), false);
		const undoSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content"));
		await undoBtn.click();
		assert.equal((await undoSaved).status(), 200);
		assert.equal(await redoBtn.isDisabled(), false);
		const redoSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content"));
		await redoBtn.click();
		assert.equal((await redoSaved).status(), 200);

		// 4. Proof page order mode + customer note + contact persistence
		await page.goto(`${origin}/proof/${suiteId}`);
		await page.locator("article").nth(2).waitFor();
		await page.locator("[data-proof-contact-name]").fill("NORTH 联系人");
		await page.locator("[data-proof-contact-info]").fill("13800138000");
		await page.getByText("确认稿件直接大货", { exact: true }).click();
		await page.locator("textarea").fill("织唛底色偏暖米白");
		await page.locator("input[type=checkbox]").last().check();
		const submitDone = page.waitForResponse((res) =>
			res.request().method() === "POST" && res.url().endsWith(`/projects/${suiteId}/submit`));
		await page.getByRole("button", { name: "确认无误，提交设计稿" }).click();
		assert.equal((await submitDone).status(), 200);
		await page.locator("[data-proof-customer-note]").waitFor();
		assert.match(await page.locator("[data-proof-customer-note]").textContent(), /织唛底色偏暖米白/);
		assert.match(await page.locator("[data-proof-customer-contact]").textContent(), /NORTH 联系人 · 13800138000/);
		assert.match(await page.locator("main").textContent(), /确认稿件直接大货/);

		await page.reload();
		await page.locator("[data-proof-customer-note]").waitFor();
		assert.match(await page.locator("[data-proof-customer-note]").textContent(), /织唛底色偏暖米白/);
		assert.match(await page.locator("[data-proof-customer-contact]").textContent(), /NORTH 联系人 · 13800138000/);
		assert.match(await page.locator("main").textContent(), /确认稿件直接大货/);
		assert.deepEqual(pageErrors, []);
	} finally {
		await page.close();
	}
});

test("browser: quick scene links, care logo upload, history/work-order sync, and 390px mobile overflow checks", { timeout: 45_000 }, async () => {
	const page = await newPage();
	const pageErrors = [];
	page.on("pageerror", (err) => pageErrors.push(err.message));
	try {
		// 1. HomePage quick link -> /configure?scene=size
		await page.goto(`${origin}/`);
		await page.getByRole("link", { name: "只要码标" }).click();
		await page.waitForURL(/\/configure\?scene=size/);
		await page.locator("[data-configure-size-picker]").waitFor();
		assert.equal((await page.locator("[data-configure-size-preview]").textContent())?.trim(), "M");

		// 2. /configure?scene=care with uploaded PNG logo persists logoImage into canvas
		await page.goto(`${origin}/configure?scene=care`);
		await page.getByRole("button", { name: "上传图片" }).click();
		const tinyPng = Buffer.from(
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
			"base64",
		);
		await page.locator('input[type="file"]').setInputFiles({
			name: "care-logo.png",
			mimeType: "image/png",
			buffer: tinyPng,
		});
		await page.getByText("已选图片将随项目自动上传至画板").waitFor();
		await page.getByRole("button", { name: "保存并进入设计稿确认 →" }).click();
		await page.waitForURL(/\/canvas\?projectId=/);
		const careProjectId = new URL(page.url()).searchParams.get("projectId");
		await page.locator("[data-canvas-active]").waitFor();
		const careBundle = await (await worker.dispatchFetch(`${origin}/api/projects/${careProjectId}`)).json();
		assert.equal(careBundle.items[0].materialType, "single_end_care_label");
		assert.ok(
			careBundle.items[0].content.paramImages?.some((img) => img.paramKey === "extraIcon_logo") &&
				careBundle.items[0].content.canvasElements?.["extraIcon:logo"],
			"expected care label uploaded logo to persist into project",
		);

		// 3. Submit via /proof/:id with orderMode + customerNote + contact -> verify in /projects and WorkOrderPreview
		await page.goto(`${origin}/proof/${careProjectId}`);
		await page.locator("article").first().waitFor();
		await page.locator("[data-proof-contact-name]").fill("洗标客户");
		await page.locator("[data-proof-contact-info]").fill("wx-care-01");
		await page.getByText("确认稿件直接大货", { exact: true }).click();
		await page.locator("textarea").fill("洗标耐水洗油墨");
		await page.locator("input[type=checkbox]").last().check();
		const submitDone = page.waitForResponse((res) =>
			res.request().method() === "POST" && res.url().endsWith(`/projects/${careProjectId}/submit`));
		await page.getByRole("button", { name: "确认无误，提交设计稿" }).click();
		assert.equal((await submitDone).status(), 200);

		await page.goto(`${origin}/projects`);
		await page.getByText("洗标耐水洗油墨").first().waitFor();
		const histText = (await page.locator("main").textContent()) ?? "";
		assert.match(histText, /直接大货/);
		assert.match(histText, /备注：洗标耐水洗油墨/);

		await page.goto(`${origin}/canvas?projectId=${careProjectId}`);
		await page.locator("[data-canvas-active]").waitFor();
		await page.getByRole("button", { name: "预览生产工单" }).click();
		await page.getByText("下单意向：确认稿件直接大货").waitFor();
		await page.getByText("客户联系：洗标客户 · wx-care-01").waitFor();
		await page.getByText("客户备注：洗标耐水洗油墨").waitFor();

		// 4. 390px mobile horizontal overflow check across core Phase 1 routes
		await page.setViewportSize({ width: 390, height: 844 });
		for (const route of ["/", "/configure", "/configure?scene=size", "/configure?scene=care", `/proof/${careProjectId}`, "/projects"]) {
			await page.goto(`${origin}${route}`);
			await page.waitForLoadState("networkidle");
			const metrics = await page.evaluate(() => ({
				scrollWidth: document.documentElement.scrollWidth,
				innerWidth: window.innerWidth,
			}));
			assert.ok(
				metrics.scrollWidth <= metrics.innerWidth + 1,
				`horizontal overflow on ${route} at 390px: scrollWidth=${metrics.scrollWidth}, innerWidth=${metrics.innerWidth}`,
			);
		}
		assert.deepEqual(pageErrors, []);
	} finally {
		await page.close();
	}
});

test("browser: preset icon & divider inherit bg contrast, support custom color in toolbar + SVG, and unify preview tab names", { timeout: 45_000 }, async () => {
	const page = await newPage();
	const pageErrors = [];
	page.on("pageerror", (err) => pageErrors.push(err.message));
	try {
		await page.goto(`${origin}/configure?scene=main`);
		await page.getByRole("button", { name: "实缝效果", exact: true }).waitFor();
		await page.getByRole("button", { name: "规格线稿", exact: true }).waitFor();
		await page.getByRole("button", { name: "保存并进入设计稿确认 →" }).click();
		await page.waitForURL(/\/canvas\?projectId=/);
		const projectId = new URL(page.url()).searchParams.get("projectId");

		// Confirm unified tab names on /canvas too
		await page.getByRole("button", { name: "实缝效果", exact: true }).waitFor();
		await page.getByRole("button", { name: "规格线稿", exact: true }).waitFor();

		// Switch label bg to dark moss green (#536457)
		const bgSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			res.request().postDataJSON().content.canvasVisual?.baseColor === "#536457");
		await page.getByRole("button", { name: "底色：苔绿" }).click();
		assert.equal((await bgSaved).status(), 200);

		// Insert dashed divider ("虚线") and confirm it does NOT inherit hardcoded dark ink color
		const lineBtn = page.getByRole("button", { name: /虚线/ }).first();
		const lineSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			Object.values(res.request().postDataJSON().content.presetIconBySlot ?? {}).includes("line_dotted"));
		await lineBtn.click();
		assert.equal((await lineSaved).status(), 200);

		// Toolbar shows color picker for selected presetIcon element
		const toolbar = page.locator("[data-preset-icon-color-toolbar]");
		await toolbar.waitFor();
		const colorLineSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			Object.values(res.request().postDataJSON().content.presetIconColors ?? {}).some((v) => String(v).toLowerCase() === "#a24f3f"));
		await toolbar.getByRole("button", { name: /砖红/ }).click();
		assert.equal((await colorLineSaved).status(), 200);

		// Verify divider custom color exports into factory SVG
		const bundle = await (await worker.dispatchFetch(`${origin}/api/projects/${projectId}`)).json();
		const itemId = bundle.items[0].id;
		const svgRes = await worker.dispatchFetch(`${origin}/api/projects/${projectId}/items/${itemId}/artwork.svg`);
		assert.equal(svgRes.status, 200);
		const svg = await svgRes.text();
		assert.match(svg, /stroke="#a24f3f"/i);

		// Clicking "跟随标面" clears the override
		const resetSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			Object.keys(res.request().postDataJSON().content.presetIconColors ?? {}).length === 0);
		await toolbar.getByRole("button", { name: "跟随标面" }).click();
		assert.equal((await resetSaved).status(), 200);

		// Confirm divider inherits light foreground color on dark bg (NOT #252422 ink)
		const lineColor = await page.locator('[data-canvas-active] [data-canvas-element^="presetIcon:"] span').first().evaluate((el) =>
			getComputedStyle(el).borderTopColor);
		assert.notEqual(lineColor, "rgb(37, 36, 34)", `divider must inherit light color on dark bg, got ${lineColor}`);
		assert.deepEqual(pageErrors, []);
	} finally {
		await page.close();
	}
});

test("browser: canvas conflict guardrails auto-invert text on base color change, warn on low contrast / small font, and one-click fix", { timeout: 45_000 }, async () => {
	const page = await newPage();
	const pageErrors = [];
	page.on("pageerror", (err) => pageErrors.push(err.message));
	try {
		await page.goto(`${origin}/configure?scene=main`);
		await page.getByRole("button", { name: "保存并进入设计稿确认 →" }).click();
		await page.waitForURL(/\/canvas\?projectId=/);
		await page.locator("[data-canvas-active]").waitFor();

		// 1. Changing base color to dark moss green auto-inverts dark #252422 text to light #FBFAF6
		const bgDarkSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			res.request().postDataJSON().content.canvasVisual?.baseColor === "#536457" &&
			res.request().postDataJSON().content.textStyles?.logoText?.color?.toUpperCase() === "#FBFAF6");
		await page.getByRole("button", { name: "底色：苔绿" }).click();
		assert.equal((await bgDarkSaved).status(), 200);
		assert.equal(await page.locator("[data-canvas-conflicts-banner]").count(), 0);

		// 2. Manually forcing dark ink text on dark green shows low-contrast conflict banner
		await page.locator('[data-canvas-active] [data-canvas-element="logoText"]').click();
		const textStyleBar = page.locator("[data-text-style-toolbar]");
		await textStyleBar.waitFor();
		const forceDarkSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			res.request().postDataJSON().content.textStyles?.logoText?.color?.toUpperCase() === "#252422");
		await textStyleBar.getByRole("button", { name: "墨色" }).click();
		assert.equal((await forceDarkSaved).status(), 200);

		const banner = page.locator("[data-canvas-conflicts-banner]");
		await banner.waitFor();
		assert.match((await banner.textContent()) ?? "", /对比度偏低/);

		// 3. One-click contrast fix restores light #FBFAF6 and clears the banner
		const fixSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content") &&
			res.request().postDataJSON().content.textStyles?.logoText?.color?.toUpperCase() === "#FBFAF6");
		await banner.getByRole("button", { name: "一键调整对比色" }).click();
		assert.equal((await fixSaved).status(), 200);
		assert.equal(await banner.count(), 0);

		// 4. Setting font size below 1.3mm surfaces small-font warning
		const sizeInput = textStyleBar.locator('input[type="number"]').first();
		await sizeInput.fill("1.0");
		await sizeInput.dispatchEvent("change");
		await banner.waitFor();
		assert.match((await banner.textContent()) ?? "", /小于 1\.3 mm/);
		assert.deepEqual(pageErrors, []);
	} finally {
		await page.close();
	}
});

test("browser: sewn mode hides editable/fold dashed guides (keeps stitch lines), overlap warning triggers, and proof shows risk summary", { timeout: 45_000 }, async () => {
	const page = await newPage();
	const pageErrors = [];
	page.on("pageerror", (err) => pageErrors.push(err.message));
	try {
		await page.goto(`${origin}/configure?scene=main`);
		await page.getByRole("button", { name: "保存并进入设计稿确认 →" }).click();
		await page.waitForURL(/\/canvas\?projectId=/);
		const projectId = new URL(page.url()).searchParams.get("projectId");
		const active = page.locator("[data-canvas-active]");
		await active.waitFor();

		// 1. Sewn mode hides inner dashed editable box & fold lines, keeps stitch line handle(s)
		await page.getByRole("button", { name: "实缝效果", exact: true }).click();
		assert.equal(await active.locator('[aria-label^="可编辑区"]').count(), 0);
		assert.equal(await active.locator('[data-guide-handle="fold"]').count(), 0);

		// Spec mode restores editable region dashed box
		await page.getByRole("button", { name: "规格线稿", exact: true }).click();
		assert.equal(await active.locator('[aria-label^="可编辑区"]').count(), 1);

		// 2. Center both logoText and subtitle vertically so they overlap cleanly
		await active.locator('[data-canvas-element="logoText"]').click();
		const c1 = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content"));
		await page.getByRole("button", { name: "垂直居中", exact: true }).click();
		assert.equal((await c1).status(), 200);

		await active.locator('[data-canvas-element="text:subtitle"]').click();
		const c2 = page.waitForResponse((res) =>
			res.request().method() === "PATCH" && res.url().includes("/content"));
		await page.getByRole("button", { name: "垂直居中", exact: true }).click();
		assert.equal((await c2).status(), 200);

		const banner = page.locator("[data-canvas-conflicts-banner]");
		await banner.waitFor();
		assert.match((await banner.textContent()) ?? "", /明显重叠/);

		// 3. Proof page shows pre-submit risk summary with link back to canvas
		await page.goto(`${origin}/proof/${projectId}`);
		const summary = page.locator("[data-proof-conflicts-summary]");
		await summary.waitFor();
		assert.match((await summary.textContent()) ?? "", /明显重叠/);
		assert.equal(await summary.getByRole("link", { name: "返回画板修改" }).count(), 1);
		assert.deepEqual(pageErrors, []);
	} finally {
		await page.close();
	}
});

test("后台新建材质/空白标/套装/常规商品与前台全链路实时一致", { timeout: 60_000 }, async () => {
	const png1x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=", "base64");
	const page = await newPage();
	const pageErrors = [];
	page.on("pageerror", (err) => pageErrors.push(err.message));
	try {
		await page.goto(`${origin}/admin`);
		await page.getByLabel("管理口令").fill(adminToken);
		await page.getByRole("button", { name: "进入后台" }).click();
		await page.getByRole("button", { name: "材质库", exact: true }).waitFor();

		// 1. 新建已发布材质「有机棉织带」并添加自定义颜色「酒红」(#6b1d2f)
		await page.getByRole("button", { name: "材质库", exact: true }).click();
		await page.getByRole("button", { name: "新建", exact: true }).click();
		await page.getByRole("heading", { name: "新建材质" }).waitFor();
		await page.getByLabel("材质名称").fill("有机棉织带");
		await page.getByLabel("成分").fill("100% Organic Cotton");
		await page.getByLabel("状态").selectOption("published");
		await page.getByRole("button", { name: "＋ 加颜色" }).click();
		const colorLabelInputs = page.locator('input[placeholder="颜色名称"]');
		await colorLabelInputs.last().fill("酒红");
		const hexInputs = page.locator('input[placeholder="#hex"]');
		await hexInputs.last().fill("#6b1d2f");
		await page.getByRole("button", { name: "创建材质", exact: true }).click();
		await page.getByText("已创建材质", { exact: true }).waitFor();

		// 2. 切换「空白标」，用行内表单创建苔绿底色主唛「森林有机主唛」并发布
		await page.getByRole("button", { name: "空白标", exact: true }).click();
		await page.getByRole("button", { name: "新建空白标", exact: true }).click();
		await page.getByLabel("新空白标名称").fill("森林有机主唛");
		await page.getByLabel("初始材质").selectOption({ label: "有机棉织带" });
		await page.getByRole("button", { name: "确认创建", exact: true }).click();
		await page.getByText("已创建草稿空白标", { exact: true }).waitFor();

		await page.getByLabel("样卡品牌字").fill("FOREST");
		await page.getByLabel("样卡副标").fill("ORGANIC");
		await page.getByRole("button", { name: "苔绿", exact: true }).click();
		await page.getByLabel("成品宽 (mm)").fill("55");
		await page.getByLabel("成品高 (mm)").fill("22");
		await page.getByLabel("参考单价（美分）").fill("35");
		await page.getByLabel("上传实物案例").setInputFiles({
			name: "forest.png",
			mimeType: "image/png",
			buffer: png1x1,
		});
		await page.getByText("已上传实物案例图", { exact: true }).waitFor();
		await page.getByText("FOREST", { exact: true }).first().waitFor();
		await page.getByText("ORGANIC", { exact: true }).first().waitFor();
		await page.getByRole("button", { name: "保存", exact: true }).click();
		await page.getByText("已保存空白标", { exact: true }).waitFor();
		await page.getByRole("button", { name: "发布到样式库", exact: true }).click();
		await page.getByText("已发布，前端样式库可见", { exact: true }).waitFor();

		const tplHref = await page.getByRole("link", { name: "在前端查看 ↗" }).getAttribute("href");
		assert.ok(tplHref && tplHref.startsWith("/products/"), `expected product link, got ${tplHref}`);

		// 3. 切换「品牌套装」，新建套装「森林有机三件套」并发布
		await page.getByRole("button", { name: "品牌套装", exact: true }).click();
		await page.getByRole("button", { name: "新建套装", exact: true }).click();
		await page.getByRole("heading", { name: "新建品牌套装" }).waitFor();
		await page.getByLabel("套装名称").fill("森林有机三件套");
		await page.getByLabel("预览品牌字").fill("FOREST SET");
		await page.getByRole("button", { name: "苔绿", exact: true }).click();
		const mainSelect = page.getByLabel("主唛");
		const forestOptVal = await mainSelect.locator("option", { hasText: "森林有机主唛" }).getAttribute("value");
		assert.ok(forestOptVal, "expected 森林有机主唛 in suite main selector");
		await mainSelect.selectOption(forestOptVal);
		await page.getByLabel("套装参考价（美分）").fill("58");
		await page.getByLabel("状态").selectOption("published");
		await page.getByRole("button", { name: "创建套装", exact: true }).click();
		await page.getByText("已创建品牌套装", { exact: true }).waitFor();

		// 4. 切换「常规商品」，新建已发布商品「牛皮纸吊粒」
		await page.getByRole("button", { name: "常规商品", exact: true }).click();
		await page.getByRole("button", { name: "新建", exact: true }).click();
		await page.getByRole("heading", { name: "新建常规商品" }).waitFor();
		await page.getByLabel("商品名称").fill("牛皮纸吊粒");
		await page.getByLabel("单价（美分）").fill("25");
		await page.getByLabel("状态").selectOption("published");
		await page.getByRole("button", { name: "创建商品", exact: true }).click();
		await page.getByText("已创建常规商品", { exact: true }).waitFor();

		// 5. 验证前台 /styles：新材质筛选、新空白标、新套装均一致
		await page.goto(`${origin}/styles`);
		await page.locator("[data-catalog-more-filters]").click();
		const matFilterBtn = page.getByRole("button", { name: "有机棉织带", exact: true });
		await matFilterBtn.waitFor();
		await matFilterBtn.click();
		await page.getByText("森林有机主唛").first().waitFor();
		await page.getByText("有机棉织带 · 55×22mm").waitFor();
		await page.getByRole("button", { name: "重置筛选", exact: true }).click();
		await page.getByText("森林有机三件套").first().waitFor();

		// 6. 验证前台商品详情页与画板：苔绿底色 + 自定义颜色「酒红」透传
		await page.goto(`${origin}${tplHref}`);
		const surface = page.locator("[data-detail-preview-surface]");
		await surface.waitFor();
		assert.equal(await surface.getAttribute("data-preview-tone"), "moss");
		await page.getByRole("button", { name: "实缝效果", exact: true }).waitFor();
		await page.getByRole("button", { name: "进画板编辑内容", exact: true }).click();
		await page.waitForURL(/\/canvas\?projectId=/);
		const activeItem = page.locator("[data-canvas-active]");
		await activeItem.waitFor();
		const bg = await activeItem.evaluate((el) => getComputedStyle(el).backgroundColor);
		assert.equal(bg, "rgb(83, 100, 87)", `expected moss #536457 canvas bg, got ${bg}`);
		await page.getByRole("button", { name: "底色：酒红" }).waitFor();

		// 7. 验证前台 /configure：显示「有机棉织带」及其自定义底色「酒红」
		await page.goto(`${origin}/configure`);
		await page.getByRole("button", { name: /有机棉织带/ }).click();
		await page.getByRole("button", { name: "底色：酒红" }).waitFor();

		// 8. 验证前台 /goods：显示「牛皮纸吊粒」
		await page.goto(`${origin}/goods`);
		await page.getByText("牛皮纸吊粒").waitFor();

		assert.deepEqual(pageErrors, []);
	} finally {
		await page.close();
	}
});

function assertBoxStrictlyInside(childBox, parentBox, label, minInsetX = 0, minInsetY = 0) {
	const tol = 0.5;
	assert.ok(childBox, `${label}: child bounding box missing`);
	assert.ok(parentBox, `${label}: parent bounding box missing`);
	assert.ok(
		childBox.width > 0 || childBox.height > 0,
		`${label}: child box has zero extent (${childBox.width}x${childBox.height})`,
	);
	const cLeft = childBox.x;
	const cRight = childBox.x + childBox.width;
	const cTop = childBox.y;
	const cBottom = childBox.y + childBox.height;
	const pLeft = parentBox.x;
	const pRight = parentBox.x + parentBox.width;
	const pTop = parentBox.y;
	const pBottom = parentBox.y + parentBox.height;
	assert.ok(
		cLeft >= pLeft + minInsetX - tol &&
			cRight <= pRight - minInsetX + tol &&
			cTop >= pTop + minInsetY - tol &&
			cBottom <= pBottom - minInsetY + tol,
		`${label}: child ${JSON.stringify(childBox)} escapes parent ${JSON.stringify(parentBox)} (minInset ${minInsetX}, ${minInsetY})`,
	);
}

function assertBoxesDoNotOverlap(boxA, boxB, label) {
	const tol = 0.5;
	assert.ok(boxA, `${label}: boxA missing`);
	assert.ok(boxB, `${label}: boxB missing`);
	const separated =
		boxA.x + boxA.width <= boxB.x + tol ||
		boxB.x + boxB.width <= boxA.x + tol ||
		boxA.y + boxA.height <= boxB.y + tol ||
		boxB.y + boxB.height <= boxA.y + tol;
	assert.ok(
		separated,
		`${label}: ${JSON.stringify(boxA)} overlaps ${JSON.stringify(boxB)}`,
	);
}

test("browser: 视觉几何审计 — 车缝针迹与辅助线严格在标签内且配置器/画板/详情页一致", { timeout: 45_000 }, async () => {
	const page = await newPage();
	const pageErrors = [];
	page.on("pageerror", (err) => pageErrors.push(err.message));
	try {
		// 1. /configure?scene=tee (后台模板锁定工艺规格，无前端折/缝/尺寸修改入口)
		await page.goto(`${origin}/configure?scene=tee`);
		await page.locator("[data-configure-locked-specs]").waitFor();
		assert.equal(await page.getByRole("button", { name: /自定义毫米尺寸/ }).count(), 0);
		assert.equal(await page.locator("select").count(), 0, "expected no fold/fix/placement selects on /configure");
		const cfgPhys = page.locator("[data-configure-physical-label]");
		await cfgPhys.waitFor();
		const cfgPhysBox = await cfgPhys.boundingBox();
		assert.equal(await cfgPhys.locator("[data-sew-guide-zone]").count(), 0);
		assert.equal(await cfgPhys.locator("[data-sew-guide-line]").count(), 0);
		assert.equal(await cfgPhys.locator("[data-sew-stitch]").count(), 2);
		for (const side of ["left", "right"]) {
			const stitchBox = await cfgPhys.locator(`[data-sew-stitch="${side}"]`).boundingBox();
			assertBoxStrictlyInside(stitchBox, cfgPhysBox, `configure tee sewn stitch:${side}`, 1, 0);
		}

		// 开启车缝位辅助：只显示禁印区与红色边界线，不再叠平行针迹线
		await page.locator("[data-configure-toggle-sew-guides]").click();
		assert.equal(await cfgPhys.locator("[data-sew-guide-zone]").count(), 2);
		assert.equal(await cfgPhys.locator("[data-sew-guide-line]").count(), 2);
		assert.equal(await cfgPhys.locator("[data-sew-guide-label]").count(), 1);
		assert.equal(await cfgPhys.locator("[data-sew-stitch]").count(), 0);
		for (const side of ["left", "right"]) {
			const zoneBox = await cfgPhys.locator(`[data-sew-guide-zone="${side}"]`).boundingBox();
			assertBoxStrictlyInside(zoneBox, cfgPhysBox, `configure tee sewn zone:${side}`);
		}
		assertBoxStrictlyInside(
			await cfgPhys.locator("[data-sew-guide-label]").boundingBox(),
			cfgPhysBox,
			"configure tee sewn badge",
		);

		// 切到规格线稿：保留禁印区、边界线与两端折位线（无针迹线）
		await page.getByRole("button", { name: "规格线稿", exact: true }).click();
		const cfgSchem = page.locator("[data-configure-schematic]");
		await cfgSchem.waitFor();
		const cfgSchemLabelBox = await cfgSchem.locator("[data-configure-schematic-label]").boundingBox();
		assert.equal(await cfgSchem.locator("[data-sew-guide-zone]").count(), 2);
		assert.equal(await cfgSchem.locator("[data-sew-guide-line]").count(), 2);
		assert.equal(await cfgSchem.locator("[data-sew-stitch]").count(), 0);
		assert.equal(await cfgSchem.locator("[data-spec-fold-line]").count(), 2);
		for (const side of ["left", "right"]) {
			assertBoxStrictlyInside(
				await cfgSchem.locator(`[data-sew-guide-zone="${side}"]`).boundingBox(),
				cfgSchemLabelBox,
				`configure tee schematic zone:${side}`,
			);
			assertBoxStrictlyInside(
				await cfgSchem.locator(`[data-sew-guide-line="${side}"]`).boundingBox(),
				cfgSchemLabelBox,
				`configure tee schematic seam line:${side}`,
				1,
				0,
			);
		}
		for (const kind of ["end_left", "end_right"]) {
			assertBoxStrictlyInside(
				await cfgSchem.locator(`[data-spec-fold-line="${kind}"]`).boundingBox(),
				cfgSchemLabelBox,
				`configure tee schematic fold:${kind}`,
				1,
				0,
			);
		}

		// 2. 保存进入 /canvas
		await page.getByRole("button", { name: "保存并进入设计稿确认 →" }).click();
		await page.waitForURL(/\/canvas\?projectId=/);
		const active = page.locator("[data-canvas-active]");
		await active.waitFor();
		await page.getByRole("button", { name: "实缝效果", exact: true }).click();

		const activeBox = await active.boundingBox();
		assert.equal(await active.locator("[data-sew-guide-zone]").count(), 0);
		assert.equal(await active.locator('[aria-label^="可编辑区"]').count(), 0);
		assert.equal(await active.locator("[data-sew-stitch]").count(), 2);
		for (const side of ["left", "right"]) {
			assertBoxStrictlyInside(
				await active.locator(`[data-sew-stitch="${side}"]`).boundingBox(),
				activeBox,
				`canvas sewn stitch:${side}`,
				1,
				0,
			);
		}
		const canvasEls = active.locator("[data-canvas-element]");
		const elCount = await canvasEls.count();
		for (let i = 0; i < elCount; i += 1) {
			assertBoxStrictlyInside(
				await canvasEls.nth(i).boundingBox(),
				activeBox,
				`canvas element #${i}`,
			);
		}

		// 画板开启车缝位辅助：只保留禁印区+边界线+标签，隐藏平行针迹线
		await page.locator("[data-toggle-sew-guides]").click();
		assert.equal(await active.locator("[data-sew-guide-zone]").count(), 2);
		assert.equal(await active.locator("[data-sew-guide-line]").count(), 2);
		assert.equal(await active.locator("[data-sew-guide-label]").count(), 1);
		assert.equal(await active.locator("[data-sew-stitch]").count(), 0);
		for (const side of ["left", "right"]) {
			assertBoxStrictlyInside(
				await active.locator(`[data-sew-guide-zone="${side}"]`).boundingBox(),
				activeBox,
				`canvas sewn zone:${side}`,
			);
		}
		assertBoxStrictlyInside(
			await active.locator("[data-sew-guide-label]").boundingBox(),
			activeBox,
			"canvas sewn badge",
		);

		// 画板规格线稿：缝份区 + 折位线 + 可印区标签，无针迹线，4 条外部标注互相及与标签/手柄零重叠
		await page.getByRole("button", { name: "规格线稿", exact: true }).click();
		const activeSpecBox = await active.boundingBox();
		assert.equal(await active.locator("[data-spec-seam-zone]").count(), 2);
		assert.equal(await active.locator("[data-spec-seam-line]").count(), 2);
		assert.equal(await active.locator("[data-sew-stitch]").count(), 0);
		assert.equal(await active.locator("[data-spec-fold-line]").count(), 2);
		assert.equal((await active.locator("[data-editable-region-tag]").textContent())?.trim(), "可印区");
		const legendText = await page.locator("[data-guide-legend]").first().innerText();
		for (const term of ["不印制", "缝份", "缝迹", "折位", "可见高", "可印区"]) {
			assert.ok(legendText.includes(term), `GuideLegend missing term: ${term} (got: ${legendText})`);
		}
		for (const side of ["left", "right"]) {
			assertBoxStrictlyInside(
				await active.locator(`[data-spec-seam-zone="${side}"]`).boundingBox(),
				activeSpecBox,
				`canvas spec zone:${side}`,
			);
		}
		for (const kind of ["end_left", "end_right"]) {
			assertBoxStrictlyInside(
				await active.locator(`[data-spec-fold-line="${kind}"]`).boundingBox(),
				activeSpecBox,
				`canvas spec fold:${kind}`,
				1,
				0,
			);
		}
		const moveHandleBox = await page.locator("[data-item-move-handle]").first().boundingBox();
		const dimLabels = active.locator("[data-spec-dim-label]");
		const dimLabelCount = await dimLabels.count();
		assert.equal(dimLabelCount, 4, `expected exactly 4 spec dim labels (w/h/seam/fold), got ${dimLabelCount}`);
		const dimEntries = [];
		for (let i = 0; i < dimLabelCount; i += 1) {
			const dimLabel = dimLabels.nth(i);
			const text = ((await dimLabel.textContent()) ?? "").trim();
			const dimBox = await dimLabel.boundingBox();
			assertBoxesDoNotOverlap(dimBox, activeSpecBox, `spec dim "${text}" vs label`);
			if (moveHandleBox) {
				assertBoxesDoNotOverlap(dimBox, moveHandleBox, `spec dim "${text}" vs move handle`);
			}
			dimEntries.push({ text, box: dimBox });
		}
		for (let i = 0; i < dimEntries.length; i += 1) {
			for (let j = i + 1; j < dimEntries.length; j += 1) {
				assertBoxesDoNotOverlap(
					dimEntries[i].box,
					dimEntries[j].box,
					`spec dim "${dimEntries[i].text}" vs "${dimEntries[j].text}"`,
				);
			}
		}
		assert.match(
			(await active.locator("[data-spec-bottom-caption]").textContent()) ?? "",
			/折位\s*\d+(?:\.\d+)?mm/,
		);

		// 细边框开启后显示边框色选择器，修改为砖红 (#A24F3F) 并持久化
		await page.getByRole("button", { name: "细边框", exact: true }).click();
		const borderPicker = page.locator("[data-border-frame-color-picker]");
		await borderPicker.waitFor();
		const colorSaved = page.waitForResponse((res) =>
			res.request().method() === "PATCH" &&
			res.url().includes("/content") &&
			res.request().postDataJSON().content.canvasVisual?.borderFrameColor?.toUpperCase() === "#A24F3F");
		await borderPicker.getByRole("button", { name: "边框色：砖红" }).click();
		assert.equal((await colorSaved).status(), 200);
		const computedBorderColor = await active
			.locator("[data-canvas-border-frame]")
			.evaluate((el) => getComputedStyle(el).borderColor);
		assert.equal(computedBorderColor, "rgb(162, 79, 63)");

		// 3. /configure?scene=care (25x60 洗水标 上端缝)
		await page.goto(`${origin}/configure?scene=care`);
		const carePhys = page.locator("[data-configure-physical-label]");
		await carePhys.waitFor();
		const careBox = await carePhys.boundingBox();
		assert.equal(await carePhys.locator('[data-sew-stitch="top"]').count(), 1);
		assertBoxStrictlyInside(
			await carePhys.locator('[data-sew-stitch="top"]').boundingBox(),
			careBox,
			"configure care sewn stitch:top",
			0,
			1,
		);

		// 4. /styles -> 第一个空白标详情页 /products/:slug
		await page.goto(`${origin}/styles`);
		const firstProductLink = page.locator('a[href^="/products/"]').first();
		await firstProductLink.waitFor();
		await firstProductLink.click();
		const detailSurface = page.locator("[data-detail-preview-surface]");
		await detailSurface.waitFor();
		const detailBox = await detailSurface.boundingBox();
		assert.ok(
			Math.max(detailBox.width, detailBox.height) >= 140,
			`expected readable detail preview >= 140px, got ${detailBox.width}x${detailBox.height}`,
		);
		const detailStitches = detailSurface.locator("[data-sew-stitch]");
		const detailStitchCount = await detailStitches.count();
		if (detailStitchCount > 0) {
			for (let i = 0; i < detailStitchCount; i += 1) {
				assertBoxStrictlyInside(
					await detailStitches.nth(i).boundingBox(),
					detailBox,
					`detail sewn stitch #${i}`,
				);
			}
			await page.locator("[data-detail-toggle-sew-guides]").click();
			const detailZones = detailSurface.locator("[data-sew-guide-zone]");
			assert.ok((await detailZones.count()) > 0, "detail toggle should render seam zones");
			assert.equal(await detailSurface.locator("[data-sew-stitch]").count(), 0);
			for (let i = 0; i < (await detailZones.count()); i += 1) {
				assertBoxStrictlyInside(
					await detailZones.nth(i).boundingBox(),
					detailBox,
					`detail sewn zone #${i}`,
				);
			}
		}

		// 5. /custom 仅通过已发布模板或上传文件建项，无自由折法/车缝位编辑入口
		await page.goto(`${origin}/custom`);
		await page.locator("[data-custom-template-picker]").waitFor();
		await page.locator("[data-custom-total]").waitFor();
		assert.equal(await page.locator("select").count(), 1, "expected only 物料类型 select on /custom template tab");
		assert.equal(await page.getByText("折叠方式").count(), 1, "expected read-only 折叠方式 label on /custom");

		assert.deepEqual(pageErrors, []);
	} finally {
		await page.close();
	}
});

test("browser: 多标三件套规格线稿全开、码标可见高不重叠、折位示意与边框改色", { timeout: 45_000 }, async () => {
	const page = await newPage();
	const pageErrors = [];
	page.on("pageerror", (err) => pageErrors.push(err.message));
	try {
		await page.goto(`${origin}/styles`);
		await page.getByRole("button", { name: "自选模板", exact: true }).click();
		await page.getByRole("button", { name: /^选择主唛：/ }).first().click();
		await page.getByRole("button", { name: /^码标\s*未选择/ }).click();
		await page.getByRole("button", { name: /^选择码标：/ }).first().click();
		await page.getByRole("button", { name: /^洗水标\s*未选择/ }).click();
		await page.getByRole("button", { name: /^选择洗水标：/ }).first().click();
		await page.getByRole("button", { name: "确认并进入画板" }).click();
		await page.waitForURL(/\/canvas\?projectId=/);
		const projectId = new URL(page.url()).searchParams.get("projectId");
		const bundle = await (await worker.dispatchFetch(`${origin}/api/projects/${projectId}`)).json();
		const surface = page.getByRole("application", { name: "毫米画板" });
		await surface.locator("[data-canvas-item]").nth(2).waitFor();

		// 切到规格线稿：全部 3 个物料同时开启可编辑区与外部尺寸标注
		await page.getByRole("button", { name: "规格线稿", exact: true }).click();
		const canvasItems = surface.locator("[data-canvas-item]");
		assert.equal(await canvasItems.count(), 3);
		const itemBoxes = [];
		for (let i = 0; i < 3; i += 1) {
			const el = canvasItems.nth(i);
			assert.equal(await el.locator('[aria-label^="可编辑区"]').count(), 1, `item #${i} missing editable region`);
			assert.ok((await el.locator("[data-spec-dim-label]").count()) >= 2, `item #${i} missing dim labels`);
			const box = await el.boundingBox();
			itemBoxes.push(box);
			// 折位线若存在必须严格落在所属物料内
			const foldLines = el.locator("[data-spec-fold-line]");
			for (let f = 0; f < (await foldLines.count()); f += 1) {
				assertBoxStrictlyInside(await foldLines.nth(f).boundingBox(), box, `item #${i} fold #${f}`);
			}
		}

		// 检查所有直切物料不含折回文案与折位线
		for (const item of bundle.items) {
			const isStraight = item.params.wovenTaxonomy?.wovenFoldMethod === "straight_cut" ||
				(item.params.foldMethod ?? "").includes("直切");
			if (!isStraight) continue;
			const target = surface.locator(`[data-canvas-item][aria-label^="${item.name} "]`);
			if ((await target.count()) === 1) {
				assert.equal(await target.locator("[data-spec-fold-line]").count(), 0);
				const cap = (await target.locator("[data-spec-bottom-caption]").textContent()) ?? "";
				assert.doesNotMatch(cap, /折回|折位/);
			}
		}

		// 全画板任意两个标注之间不得重叠，且不得压住任何标签本体或拖动手柄
		const handleBoxes = [];
		const handles = surface.locator("[data-item-move-handle]");
		for (let h = 0; h < (await handles.count()); h += 1) {
			handleBoxes.push(await handles.nth(h).boundingBox());
		}
		const allDimLoc = surface.locator("[data-spec-dim-label]");
		const allDims = [];
		for (let i = 0; i < (await allDimLoc.count()); i += 1) {
			const loc = allDimLoc.nth(i);
			allDims.push({
				text: ((await loc.textContent()) ?? "").trim(),
				box: await loc.boundingBox(),
			});
		}
		assert.ok(allDims.length >= 6, `expected >= 6 dim labels across 3 items, got ${allDims.length}`);
		for (let i = 0; i < allDims.length; i += 1) {
			for (let j = i + 1; j < allDims.length; j += 1) {
				assertBoxesDoNotOverlap(
					allDims[i].box,
					allDims[j].box,
					`suite dim "${allDims[i].text}" (#${i}) vs "${allDims[j].text}" (#${j})`,
				);
			}
			for (let k = 0; k < itemBoxes.length; k += 1) {
				assertBoxesDoNotOverlap(
					allDims[i].box,
					itemBoxes[k],
					`suite dim "${allDims[i].text}" vs item #${k}`,
				);
			}
			for (let h = 0; h < handleBoxes.length; h += 1) {
				assertBoxesDoNotOverlap(
					allDims[i].box,
					handleBoxes[h],
					`suite dim "${allDims[i].text}" vs handle #${h}`,
				);
			}
		}

		// 洗水标可印区不得与顶部缝份禁印区重叠
		const careSpecItem = bundle.items.find((i) => i.materialType === "single_end_care_label");
		assert.ok(careSpecItem, "suite should include a care label");
		const careEl = surface.locator(`[data-canvas-item][aria-label^="${careSpecItem.name} "]`);
		const careEditableBox = await careEl.locator('[aria-label^="可编辑区"]').boundingBox();
		const careSeamBox = await careEl.locator('[data-spec-seam-zone="top"]').boundingBox();
		assertBoxesDoNotOverlap(careEditableBox, careSeamBox, "care editable region vs top seam zone");

		// 多标视觉选中区分：仅 1 个当前选中徽章，选中态实线 outline + opacity=1，未选中态无 outline + opacity<1
		const selectedBadges = surface.locator("[data-canvas-selected-badge]");
		assert.equal(await selectedBadges.count(), 1, "expected exactly 1 selected badge in suite mode");
		const badgeBox = await selectedBadges.first().boundingBox();
		for (let i = 0; i < allDims.length; i += 1) {
			assertBoxesDoNotOverlap(badgeBox, allDims[i].box, `selected badge vs suite dim "${allDims[i].text}"`);
		}
		for (let k = 0; k < itemBoxes.length; k += 1) {
			assertBoxesDoNotOverlap(badgeBox, itemBoxes[k], `selected badge vs item #${k}`);
		}
		for (let h = 0; h < handleBoxes.length; h += 1) {
			assertBoxesDoNotOverlap(badgeBox, handleBoxes[h], `selected badge vs handle #${h}`);
		}
		const activeStyle = await surface.locator("[data-canvas-item][data-canvas-active]").evaluate((el) => {
			const cs = getComputedStyle(el);
			const logicalW = Number.parseFloat(el.style.width) || el.getBoundingClientRect().width;
			const scale = logicalW > 0 ? el.getBoundingClientRect().width / logicalW : 1;
			return {
				outlineStyle: cs.outlineStyle,
				outlineWidth: Number.parseFloat(cs.outlineWidth),
				visualOutlineWidth: Number.parseFloat(cs.outlineWidth) * scale,
				opacity: Number.parseFloat(cs.opacity),
			};
		});
		assert.equal(activeStyle.outlineStyle, "solid");
		assert.ok(
			activeStyle.visualOutlineWidth >= 1.5,
			`expected active visualOutlineWidth >= 1.5, got ${activeStyle.visualOutlineWidth} (css ${activeStyle.outlineWidth})`,
		);
		assert.equal(activeStyle.opacity, 1);

		const idleItems = surface.locator("[data-canvas-item]:not([data-canvas-active])");
		assert.equal(await idleItems.count(), 2);
		for (let i = 0; i < 2; i += 1) {
			const idleStyle = await idleItems.nth(i).evaluate((el) => {
				const cs = getComputedStyle(el);
				return { outlineStyle: cs.outlineStyle, opacity: Number.parseFloat(cs.opacity) };
			});
			assert.equal(idleStyle.outlineStyle, "none");
			assert.ok(idleStyle.opacity < 1, `expected idle opacity < 1, got ${idleStyle.opacity}`);
		}

		// 点击未选中的洗水标，选中框与徽章 cleanly 转移到洗水标
		await careEl.click();
		assert.equal(await careEl.getAttribute("data-canvas-active"), "");
		assert.equal(await surface.locator("[data-canvas-selected-badge]").count(), 1);
		assert.match(
			(await surface.locator("[data-canvas-selected-badge]").textContent()) ?? "",
			/当前选中 · 洗水标/,
		);

		assert.deepEqual(pageErrors, []);
	} finally {
		await page.close();
	}
});

test("browser: 后台空白标上传顺序、实缝与规格线稿比例一致、辅助线几何包含与移除实图", { timeout: 45_000 }, async () => {
	const png1x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=", "base64");
	const page = await newPage();
	const pageErrors = [];
	page.on("pageerror", (err) => pageErrors.push(err.message));
	try {
		await page.goto(`${origin}/admin`);
		await page.getByLabel("管理口令").fill(adminToken);
		await page.getByRole("button", { name: "进入后台" }).click();
		await page.getByRole("button", { name: "新建空白标", exact: true }).click();
		await page.getByLabel("新空白标名称").fill("横版主唛一致性测试");
		await page.getByRole("button", { name: "确认创建", exact: true }).click();
		await page.getByText("已创建草稿空白标", { exact: true }).waitFor();

		// 1. 01 实物案例图位于 02 标种分类上方
		const sampleBox = await page.getByRole("region", { name: "实物案例图与 AI 解析" }).boundingBox();
		const taxonomyBox = await page.getByText("02 · 标种、材质与工艺配置").boundingBox();
		assert.ok(sampleBox && taxonomyBox && sampleBox.y < taxonomyBox.y, "expected sample upload above taxonomy section");

		// 2. 默认主唛为横版 50×18 且正面可印区有效
		assert.equal(await page.getByLabel("成品宽 (mm)").inputValue(), "50");
		assert.equal(await page.getByLabel("成品高 (mm)").inputValue(), "18");
		assert.match((await page.locator("[data-admin-printable-status]").textContent()) ?? "", /当前正面可印区/);

		// 3. 实缝效果：横版、针迹严格在内，开启车缝位辅助后仅显示禁印区
		const sewnPreview = page.locator("[data-admin-sewn-preview]");
		await sewnPreview.waitFor();
		assert.equal(await sewnPreview.getAttribute("data-printable"), "true");
		const sewnBox = await sewnPreview.boundingBox();
		assert.ok(sewnBox.width > sewnBox.height, `expected landscape main sewn preview, got ${sewnBox.width}x${sewnBox.height}`);
		const sewnRatio = sewnBox.width / sewnBox.height;
		assert.equal(await sewnPreview.locator("[data-sew-stitch]").count(), 2);
		for (const side of ["left", "right"]) {
			assertBoxStrictlyInside(
				await sewnPreview.locator(`[data-sew-stitch="${side}"]`).boundingBox(),
				sewnBox,
				`admin sewn stitch:${side}`,
				1,
				0,
			);
		}
		await page.locator("[data-admin-toggle-sew-guides]").click();
		assert.equal(await sewnPreview.locator("[data-sew-stitch]").count(), 0);
		assert.equal(await sewnPreview.locator("[data-sew-guide-zone]").count(), 2);
		for (const side of ["left", "right"]) {
			assertBoxStrictlyInside(
				await sewnPreview.locator(`[data-sew-guide-zone="${side}"]`).boundingBox(),
				sewnBox,
				`admin sewn zone:${side}`,
			);
		}

		// 4. 规格线稿：与实缝比例一致、无重复针迹线、safeArea 严格在轮廓内未被裁剪
		await page.getByRole("button", { name: "规格线稿", exact: true }).click();
		const specBody = page.locator("[data-spec-label-body]");
		await specBody.waitFor();
		const specBodyBox = await specBody.boundingBox();
		assert.ok(specBodyBox.width > specBodyBox.height, `expected landscape spec preview, got ${specBodyBox.width}x${specBodyBox.height}`);
		const specRatio = specBodyBox.width / specBodyBox.height;
		assert.ok(
			Math.abs(specRatio - sewnRatio) / sewnRatio < 0.05,
			`sewn ratio ${sewnRatio.toFixed(2)} != spec ratio ${specRatio.toFixed(2)}`,
		);
		assert.equal(await page.locator("[data-blank-preview] [data-sew-stitch]").count(), 0);
		assertBoxStrictlyInside(
			await page.locator("[data-spec-safe-area]").boundingBox(),
			specBodyBox,
			"admin spec safeArea inside body",
		);

		// 5. 切换为洗水标并套用推荐尺寸 -> 两边同步变为竖版且比例一致
		await page.getByLabel("1. 标种").selectOption("care");
		await page.getByRole("button", { name: "套用当前标种推荐尺寸" }).click();
		await page.waitForFunction(() => document.querySelector("[data-blank-preview]")?.getAttribute("data-height") === "60");
		const careSpecBox = await page.locator("[data-spec-label-body]").boundingBox();
		assert.ok(careSpecBox.height > careSpecBox.width, `expected portrait care spec preview, got ${careSpecBox.width}x${careSpecBox.height}`);
		await page.getByRole("button", { name: "实缝效果", exact: true }).click();
		const careSewnBox = await page.locator("[data-admin-sewn-preview]").boundingBox();
		assert.ok(careSewnBox.height > careSewnBox.width, `expected portrait care sewn preview, got ${careSewnBox.width}x${careSewnBox.height}`);
		const careSpecRatio = careSpecBox.width / careSpecBox.height;
		const careSewnRatio = careSewnBox.width / careSewnBox.height;
		assert.ok(
			Math.abs(careSpecRatio - careSewnRatio) / careSewnRatio < 0.05,
			`care sewn ratio ${careSewnRatio.toFixed(2)} != spec ratio ${careSpecRatio.toFixed(2)}`,
		);

		// 6. 上传并移除实物案例图，显示文件名并可恢复尚未上传
		await page.getByLabel("上传实物案例").setInputFiles({
			name: "verify-care-sample.png",
			mimeType: "image/png",
			buffer: png1x1,
		});
		await page.getByText("已上传实物案例图", { exact: true }).waitFor();
		assert.match((await page.locator("[data-sample-file-name]").textContent()) ?? "", /verify-care-sample\.png/);
		page.once("dialog", (dialog) => dialog.accept());
		await page.getByRole("button", { name: "移除图片", exact: true }).click();
		await page.getByText("已移除实物案例图", { exact: true }).waitFor();
		await page.getByText("尚未上传", { exact: true }).waitFor();

		assert.deepEqual(pageErrors, []);
	} finally {
		await page.close();
	}
});

test("browser: Batch 1 privacy isolation, retail goods price/contact, custom quote, schematic Y-containment, and admin upload/textarea fixes", { timeout: 60_000 }, async () => {
	const png1x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=", "base64");
	const freshPage = await newPage();
	const pageErrors = [];
	freshPage.on("pageerror", (err) => pageErrors.push(err.message));
	try {
		// 1. Fresh browser session on /projects must see 0 leaked projects
		await freshPage.goto(`${origin}/projects`);
		await freshPage.getByText("本机暂无项目记录", { exact: false }).waitFor();
		assert.equal(await freshPage.locator("main ul li a[href^='/proof/']").count(), 0);
		assert.doesNotMatch((await freshPage.locator("main").textContent()) ?? "", /DesignProject/);
		assert.ok(await freshPage.locator("[data-project-lookup-input]").isVisible());

		// 2. /goods and /goods/universal-poly-bag formatting + required contact guard
		await freshPage.goto(`${origin}/goods`);
		await freshPage.getByText("通用OPP包装袋", { exact: true }).waitFor();
		const goodsText = (await freshPage.locator("main").textContent()) ?? "";
		assert.match(goodsText, /\$8\.50 \/ 件/);
		assert.doesNotMatch(goodsText, /\/pc 起/);

		await freshPage.goto(`${origin}/goods/universal-poly-bag`);
		await freshPage.getByText("预估小计 $850.00", { exact: true }).waitFor();
		const detailText = (await freshPage.locator("main").textContent()) ?? "";
		assert.match(detailText, /\$8\.50 \/ 件/);
		assert.doesNotMatch(detailText, /\/pc 起/);
		await freshPage.getByRole("button", { name: "提交人工确认" }).click();
		await freshPage.getByText("请填写联系人与联系方式", { exact: false }).waitFor();
		await freshPage.getByPlaceholder("您的称呼或品牌联系人").fill("零售客户");
		await freshPage.getByPlaceholder("微信号、手机号或邮箱").fill("wx-retail-01");
		const orderRes = freshPage.waitForResponse((res) =>
			res.request().method() === "POST" && res.url().endsWith("/api/retail/orders"));
		await freshPage.getByRole("button", { name: "提交人工确认" }).click();
		assert.equal((await orderRes).status(), 200);
		await freshPage.getByText("已提交", { exact: true }).waitFor();

		// 3. /custom hides template quote on upload tab and settles on template quote
		await freshPage.goto(`${origin}/custom`);
		await freshPage.locator("[data-custom-total]").waitFor();
		const customTotal = ((await freshPage.locator("[data-custom-total]").textContent()) ?? "").trim();
		assert.match(customTotal, /^\$\d+\.\d{2}$/);
		await freshPage.getByRole("button", { name: "上传已有文件" }).click();
		assert.equal(await freshPage.locator("[data-custom-total]").count(), 0);

		// 4. /admin 规格线稿 SVG Y-containment (no 44px downward shift)
		await freshPage.goto(`${origin}/admin`);
		await freshPage.getByLabel("管理口令").fill(adminToken);
		await freshPage.getByRole("button", { name: "进入后台" }).click();
		await freshPage.getByRole("button", { name: "新建空白标", exact: true }).click();
		await freshPage.getByLabel("新空白标名称").fill("线稿Y轴回归测试");
		await freshPage.getByRole("button", { name: "确认创建", exact: true }).click();
		await freshPage.getByText("已创建草稿空白标", { exact: true }).waitFor();
		await freshPage.getByRole("button", { name: "规格线稿", exact: true }).click();
		const specBodyBox = await freshPage.locator("[data-spec-label-body]").boundingBox();
		const safeBox = await freshPage.locator("[data-spec-safe-area]").boundingBox();
		const primaryTextBox = await freshPage.locator("[data-schematic-primary]").boundingBox();
		assert.ok(specBodyBox && safeBox && primaryTextBox, "missing schematic boxes");
		assertBoxStrictlyInside(primaryTextBox, safeBox, "schematic primary text inside safe area", 0, 0);
		const safeCenterY = safeBox.y + safeBox.height / 2;
		const textCenterY = primaryTextBox.y + primaryTextBox.height / 2;
		assert.ok(
			Math.abs(textCenterY - safeCenterY) < safeBox.height * 0.35,
			`schematic text vertically shifted: textCenterY=${textCenterY}, safeCenterY=${safeCenterY}`,
		);

		// 5. /admin 产品类型规格 textarea preserves Enter newlines & trailing spaces
		await freshPage.getByRole("button", { name: "产品类型规格", exact: true }).click();
		const presetsArea = freshPage.locator("[data-product-type-presets-textarea]");
		await presetsArea.waitFor();
		await presetsArea.fill("棉 100%\nOrganic Cotton ");
		assert.equal(await presetsArea.inputValue(), "棉 100%\nOrganic Cotton ");

		// 6. /admin 常规商品 uploading an image preserves unsaved 简短说明 edits
		freshPage.once("dialog", (dialog) => dialog.accept());
		await freshPage.getByRole("button", { name: "常规商品", exact: true }).click();
		await freshPage.getByText("通用OPP包装袋").first().waitFor();
		const descBox = freshPage.getByLabel("简短说明");
		await descBox.fill("未保存的新描述测试");
		const uploadGoodRes = freshPage.waitForResponse((res) =>
			res.request().method() === "POST" && res.url().includes("/api/admin/retail-goods/") && res.url().endsWith("/image"));
		await freshPage.locator('input[type="file"]').setInputFiles({
			name: "good-test.png",
			mimeType: "image/png",
			buffer: png1x1,
		});
		assert.equal((await uploadGoodRes).status(), 200);
		await freshPage.getByText("已上传图片", { exact: true }).waitFor();
		assert.equal(await descBox.inputValue(), "未保存的新描述测试");

		assert.deepEqual(pageErrors, []);
	} finally {
		await freshPage.close();
	}
});

test("browser: 批次2 预览几何包含、折叠筛选、配置器配套报价、画板移除与确认单辅助线", { timeout: 90_000 }, async () => {
	const png1x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=", "base64");
	const p = await newPage();
	await p.setViewportSize({ width: 1440, height: 900 });
	const pageErrors = [];
	p.on("pageerror", (err) => pageErrors.push(err.message));

	const parseUsd = (text) => Number((text ?? "").replace(/[^0-9.]/g, ""));

	try {
		// 1. Header nav has 我的项目 and no dead 登录; HomePage has no /api/catalog jargon
		await p.goto(`${origin}/`);
		await p.getByRole("link", { name: "我的项目", exact: true }).waitFor();
		assert.equal(await p.locator("header").getByText("登录", { exact: true }).count(), 0);
		assert.doesNotMatch((await p.locator("main").textContent()) ?? "", /\/api\/catalog/);

		// 2. /styles filters collapsed, no 标种 duplicate facet, first card above the fold, swatches contained
		await p.goto(`${origin}/styles`);
		await p.locator('[data-swatch-label-box]').first().waitFor();
		const moreBtn = p.locator("[data-catalog-more-filters]");
		assert.equal(await moreBtn.getAttribute("aria-expanded"), "false");
		assert.equal(
			await p.locator('[aria-label="样式筛选"] p').filter({ hasText: /^标种$/ }).count(),
			0,
		);
		const firstCardBox = await p.locator("main article").first().boundingBox();
		assert.ok(firstCardBox && firstCardBox.y < 880, `first style card below fold: ${JSON.stringify(firstCardBox)}`);

		const swatchCheck = await p.evaluate(() => {
			const issues = [];
			const boxes = document.querySelectorAll("[data-swatch-label-box]");
			for (const box of boxes) {
				const br = box.getBoundingClientRect();
				const content = box.querySelector("[data-swatch-content]");
				if (!content) continue;
				const cr = content.getBoundingClientRect();
				if (cr.left < br.left - 1 || cr.right > br.right + 1 || cr.top < br.top - 1 || cr.bottom > br.bottom + 1) {
					issues.push({ kind: "content_outside", br: br.toJSON(), cr: cr.toJSON() });
				}
				if (content.scrollWidth > content.clientWidth + 1) {
					issues.push({ kind: "content_scroll_overflow", sw: content.scrollWidth, cw: content.clientWidth });
				}
				for (const child of content.querySelectorAll("[data-face-preview], [data-preview-composition], [data-preview-care-text], [data-preview-care-symbols]")) {
					const rr = child.getBoundingClientRect();
					if (rr.left < br.left - 1 || rr.right > br.right + 1 || rr.top < br.top - 1 || rr.bottom > br.bottom + 1) {
						issues.push({ kind: "child_outside", tag: child.tagName, br: br.toJSON(), rr: rr.toJSON() });
					}
				}
			}
			return { count: boxes.length, issues };
		});
		assert.ok(swatchCheck.count > 0, "expected swatches on /styles");
		assert.deepEqual(swatchCheck.issues, [], JSON.stringify(swatchCheck.issues));

		// 3. /products/:slug care detail page: no redundant swatch, /styles back link, crease clears content
		const catRes = await worker.dispatchFetch(`${origin}/api/catalog`);
		const catJson = await catRes.json();
		const careStyle = catJson.styles.find((s) => s.materialType === "single_end_care_label");
		assert.ok(careStyle, "expected a published care style");

		await p.goto(`${origin}/products/${careStyle.slug}`);
		await p.locator("[data-detail-preview-surface]").waitFor();
		assert.equal(await p.locator("[data-swatch-label-box]").count(), 0);
		assert.equal(
			await p.getByRole("link", { name: "返回样式库" }).getAttribute("href"),
			"/styles",
		);
		assert.ok((await p.locator("[data-detail-preview-surface] [data-sew-stitch]").count()) > 0);
		assert.equal(await p.locator("[data-detail-preview-surface] [data-sew-guide-zone]").count(), 0);

		await p.locator("[data-detail-toggle-sew-guides]").click();
		const detailSurfaceBox = await p.locator("[data-detail-preview-surface]").boundingBox();
		const detailZoneBox = await p.locator("[data-detail-preview-surface] [data-sew-guide-zone]").first().boundingBox();
		assert.ok(detailSurfaceBox && detailZoneBox);
		assertBoxStrictlyInside(detailZoneBox, detailSurfaceBox, "detail seam zone inside surface", 0, 0);

		await p.getByRole("button", { name: "规格线稿", exact: true }).click();
		const creaseLine = p.locator('[data-detail-fold-line="center_crease"]');
		await creaseLine.waitFor({ state: "attached" });
		const foldSurfaceBox = await p.locator("[data-detail-preview-surface]").boundingBox();
		const foldSafeBox = await p.locator("[data-detail-safe-area]").boundingBox();
		const foldContentBox = await p.locator("[data-detail-face-content]").boundingBox();
		const creaseBox = await creaseLine.evaluate((el) => el.getBoundingClientRect().toJSON());
		assert.ok(foldSurfaceBox && foldSafeBox && foldContentBox && creaseBox);
		assertBoxStrictlyInside(foldSafeBox, foldSurfaceBox, "detail safe area inside surface", 0, 0);
		assertBoxStrictlyInside(foldContentBox, foldSurfaceBox, "detail face content inside surface", 0, 0);
		assert.ok(
			foldContentBox.y + foldContentBox.height <= creaseBox.top + 1,
			`care face content crosses center crease: contentBottom=${foldContentBox.y + foldContentBox.height}, creaseTop=${creaseBox.top}`,
		);

		// 4. /configure scenes, companion quote parity, custom qty, canvas specs & item removal
		await p.goto(`${origin}/configure`);
		await p.locator("[data-configure-total]").waitFor();
		await p.getByRole("button", { name: "衬衫 / 外套（单端主唛）" }).click();
		await p.locator("[data-configure-locked-specs]").getByText("中心折").waitFor();
		await p.locator("[data-configure-locked-specs]").getByText("上端缝").waitFor();

		await p.getByRole("button", { name: "码标 / 领口·侧缝" }).click();
		await p.locator("[data-configure-size-picker]").waitFor();
		assert.equal(await p.getByLabel("品牌名").count(), 0);

		await p.getByRole("button", { name: "T恤 / 卫衣" }).click();
		await p.locator("[data-configure-total]").waitFor();
		const singleTotal = parseUsd(await p.locator("[data-configure-total]").textContent());
		await p.locator("[data-configure-include-suite]").check();
		await p.waitForFunction((prev) => {
			const el = document.querySelector("[data-configure-total]");
			return el && Number((el.textContent || "").replace(/[^0-9.]/g, "")) > prev;
		}, singleTotal);
		await p.locator("[data-configure-custom-qty]").fill("600");
		await p.getByRole("button", { name: "保存并进入设计稿确认 →" }).click();
		await p.waitForURL(/\/canvas\?projectId=/);
		await p.locator("[data-remove-item]").first().waitFor();
		assert.equal(await p.locator("[data-remove-item]").count(), 3);

		// Check Canvas specs drawer read-only lead time & MOQ min
		await p.getByRole("button", { name: "规格", exact: true }).click();
		await p.locator("[data-specs-leadtime-readonly]").waitFor();
		const qtyMin = Number(await p.locator('fieldset input[type="number"]').first().getAttribute("min"));
		assert.ok(qtyMin >= 50, `expected quantity min >= moq, got ${qtyMin}`);

		// Remove one companion item and verify persistence across reload
		await p.locator("[data-remove-item]").nth(1).click();
		await p.locator("[data-confirm-remove-item]").click();
		await p.waitForFunction(() => document.querySelectorAll("[data-remove-item]").length === 2);
		await p.reload();
		await p.locator("[data-remove-item]").first().waitFor();
		assert.equal(await p.locator("[data-remove-item]").count(), 2);

		// 5. /configure?scene=care with uploaded Logo -> /proof/:projectId
		await p.goto(`${origin}/configure?scene=care`);
		await p.locator("[data-configure-total]").waitFor();
		await p.getByRole("button", { name: "上传图片", exact: true }).click();
		await p.locator('input[type="file"]').setInputFiles({
			name: "care-logo.png",
			mimeType: "image/png",
			buffer: png1x1,
		});
		await p.getByRole("button", { name: "保存并进入设计稿确认 →" }).click();
		await p.waitForURL(/\/canvas\?projectId=/);
		await p.getByRole("link", { name: "客户确认单" }).click();
		await p.waitForURL(/\/proof\//);
		await p.locator("[data-proof-care-logo]").waitFor();
		const proofCard = p.locator("[data-proof-label-card]").first();
		assert.ok((await proofCard.locator("[data-sew-stitch]").count()) > 0);
		assert.equal(await proofCard.locator("[data-sew-guide-zone]").count(), 0);
		await p.locator("[data-proof-toggle-sew-guides]").click();
		const proofCardBox = await proofCard.boundingBox();
		const proofZoneBox = await proofCard.locator("[data-sew-guide-zone]").first().boundingBox();
		assert.ok(proofCardBox && proofZoneBox);
		assertBoxStrictlyInside(proofZoneBox, proofCardBox, "proof seam zone inside label card", 0, 0);
		const proofText = (await p.locator("main").textContent()) ?? "";
		assert.match(proofText, /版费/);
		assert.match(proofText, /打样/);

		assert.deepEqual(pageErrors, []);
	} finally {
		await p.close();
	}
});



