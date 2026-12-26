import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

// Use Wrangler's own local Workers/D1 runtime without starting a preview.
const wranglerRequire = createRequire(import.meta.resolve("wrangler/package.json"));
const { Miniflare } = wranglerRequire("miniflare");
const { build } = wranglerRequire("esbuild");

const root = new URL("../", import.meta.url);
const migrations = new URL("src/worker/db/migrations/", root);
const doubleMain = "tpl-double-end-main-minimal";
const singleMain = "tpl-single-end-main-street";
const size = "tpl-size-sport";
const care = "tpl-care-natural";
const careMaterial = "single_end_care_label";
const sizeMaterial = "single_end_size_label";
let worker;
let db;

before(async () => {
	const { outputFiles } = await build({
		absWorkingDir: fileURLToPath(root),
		stdin: {
			resolveDir: fileURLToPath(root),
			contents: `
				import app from "./src/worker/index.ts";
				export default {
					fetch(request, env, ctx) {
						const raceItem = request.headers.get("x-test-clear-composition-before-submit");
						if (!raceItem) return app.fetch(request, env, ctx);
						const db = env.DB;
						return app.fetch(request, { ...env, DB: {
							prepare(query) {
								const statement = db.prepare(query);
								if (!query.startsWith('update "projects"')) return statement;
								return {
									bind(...params) {
										return {
											async run() {
												await db.prepare("UPDATE design_items SET content_json = json_set(content_json, '$.composition', '') WHERE id = ?")
													.bind(raceItem).run();
												return statement.bind(...params).run();
											},
										};
									},
								};
							},
						} }, ctx);
					},
				};
			`,
		},
		bundle: true,
		platform: "neutral",
		format: "esm",
		write: false,
	});
	worker = new Miniflare({
		workers: [{ config: {
			name: "project-template-test",
			compatibilityDate: "2026-08-18",
			manifest: {
				mainModule: "index.js",
				modules: { "index.js": { type: "esm", contents: outputFiles[0].text } },
			},
			env: {
				DB: { type: "d1", id: "project-template-test" },
				FILES: { type: "r2", name: "project-template-files" },
			},
		} }],
	});
	db = await worker.getD1Database("DB");
	for (const migration of (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort()) {
		const sql = await readFile(new URL(migration, migrations), "utf8");
		await db.batch(sql.split("--> statement-breakpoint").map((part) => part.trim())
			.filter(Boolean).map((part) => db.prepare(part)));
	}
});

after(async () => worker?.dispose());

async function request(path, body, method = "POST", headers) {
	const res = await worker.dispatchFetch(`http://local.test/api/${path}`, body === undefined ? undefined : {
		method,
		headers: { "Content-Type": "application/json", ...headers },
		body: JSON.stringify(body),
	});
	return { status: res.status, data: res.headers.get("Content-Type")?.includes("json")
		? await res.json()
		: await res.text() };
}

function select(...ids) {
	return request("projects/from-selection", { items: ids.map((styleId) => ({ styleId })) });
}

async function counts() {
	return db.prepare("SELECT (SELECT COUNT(*) FROM projects) AS projects, (SELECT COUNT(*) FROM design_items) AS items").first();
}

async function createCustom(materialType) {
	const { status, data } = await request("projects/from-custom", {
		materialType,
		projectContext: { brandName: "自有品牌", targetLanguages: ["French"] },
		itemParams: { quantity: 750 },
	});
	assert.equal(status, 201);
	return data;
}

test("自选三款按角色排序，保留各自模板与生产默认数据", async () => {
	const { status, data: created } = await select(care, singleMain, size);
	assert.equal(status, 201);
	assert.equal(created.firstItem.templateId, singleMain);
	assert.equal(created.project.context.sourceStyleId, singleMain);
	assert.equal(created.project.context.sourceSuiteId, undefined);
	const { data: bundle } = await request(`projects/${created.project.id}`);
	assert.deepEqual(bundle.items.map((item) => item.templateId), [singleMain, size, care]);
	assert.deepEqual(bundle.items.map((item) => item.sortOrder), [0, 1, 2]);
	const { data: { detail } } = await request(`catalog/styles/${care}/detail`);
	const addedCare = bundle.items[2];
	assert.equal(addedCare.source, "template");
	assert.equal(addedCare.params.quantity, created.firstItem.params.quantity);
	for (const key of ["templateId", "materialId", "moq", "referencePriceCents", "finishedWidthMm", "wovenTaxonomy"]) {
		assert.deepEqual(addedCare.params[key], detail.itemDefaults[key], key);
	}
});

test("固定套装仍支持 slug、上下文与统一生产数量覆盖", async () => {
	const { data: { members } } = await request("catalog/suites/minimal-three-piece/detail");
	const { status, data: created } = await request("projects/from-suite", {
		suiteId: "minimal-three-piece",
		projectContext: { brandName: "固定品牌" },
		itemParams: { quantity: 800 },
	});
	assert.equal(status, 201);
	assert.equal(created.project.context.sourceSuiteId, "suite-minimal-three");
	assert.equal(created.project.context.brandName, "固定品牌");
	const { data: bundle } = await request(`projects/${created.project.id}`);
	assert.deepEqual(bundle.items.map((item) => item.templateId), members.map((member) => member.id));
	assert.deepEqual(bundle.items.map((item) => item.params.quantity), [800, 800, 800]);
});

test("拒绝重复 ID、同角色、缺少条目、下架样式及非精确 ID，且不写入项目", async () => {
	const beforeCounts = await counts();
	assert.equal((await select(doubleMain, doubleMain, care)).status, 400);
	assert.equal((await select(doubleMain, singleMain, care)).status, 400);
	assert.equal((await select(doubleMain, care)).status, 400);
	assert.equal((await select("single-end-main-street", size, care)).status, 404);
	await db.prepare("UPDATE product_templates SET status = 'draft' WHERE id = ?").bind(care).run();
	try {
		assert.equal((await select(singleMain, size, care)).status, 404);
	} finally {
		await db.prepare("UPDATE product_templates SET status = 'published' WHERE id = ?").bind(care).run();
	}
	assert.deepEqual(await counts(), beforeCounts);
});

test("D1 在最后一个条目写入失败时回滚项目和已经插入的条目", async () => {
	const orphan = "test-care-without-legacy-template";
	// Published catalog entry without the foreign-key target required by design_items.
	await db.prepare(`
		INSERT INTO product_templates (id, slug, name, material_type, status)
		VALUES (?, ?, '测试洗标', ?, 'published')
	`).bind(orphan, orphan, careMaterial).run();
	const beforeCounts = await counts();
	assert.equal((await select(singleMain, size, orphan)).status, 500);
	assert.deepEqual(await counts(), beforeCounts);
});

test("显式模板保留原项目上下文、既有条目及准确 addedItemId", async () => {
	const created = await createCustom(sizeMaterial);
	const path = `projects/${created.project.id}/items`;
	const original = (await request(`projects/${created.project.id}`)).data;
	assert.equal((await request(path, { materialType: "not-a-label" })).status, 400);
	assert.equal((await request(path, { materialType: careMaterial, styleId: "" })).status, 400);
	assert.equal((await request(path, { materialType: careMaterial, styleId: singleMain })).status, 400);
	assert.equal((await request(path, { materialType: careMaterial, styleId: "missing" })).status, 404);
	const { status, data: bundle } = await request(path, { materialType: careMaterial, styleId: care });
	assert.equal(status, 201);
	assert.deepEqual(bundle.project.context, created.project.context);
	assert.deepEqual(bundle.items[0], original.items[0]);
	const added = bundle.items.find((item) => item.id === bundle.addedItemId);
	assert.equal(added.templateId, care);
	assert.equal(added.source, "template");
	assert.equal(added.params.quantity, 750);
	assert.deepEqual(added.content.languages, ["French"]);
	assert.equal((await request(path, { materialType: careMaterial, styleId: care })).status, 409);
});

test("快速添加优先选可发布的关联样式；未选模板的自定义项目仍追加空白标", async () => {
	const created = await request("projects/from-detail", { sourceStyleId: doubleMain });
	await db.prepare(`
		INSERT INTO template_relations (id, template_id, related_template_id, material_type, sort_order)
		VALUES ('test-quick-add-care', ?, ?, ?, -1)
	`).bind(doubleMain, care, careMaterial).run();
	const related = await request(`projects/${created.data.project.id}/items`, { materialType: careMaterial });
	assert.equal(related.status, 201);
	assert.equal(related.data.items.find((item) => item.id === related.data.addedItemId).params.templateId, care);

	const draft = "tpl-care-bilingual-minimal";
	const another = await request("projects/from-detail", { sourceStyleId: doubleMain });
	const path = `projects/${another.data.project.id}/items`;
	await db.prepare(`
		INSERT INTO template_relations (id, template_id, related_template_id, material_type, sort_order)
		VALUES ('test-quick-add-draft', ?, ?, ?, -2)
	`).bind(doubleMain, draft, careMaterial).run();
	await db.prepare("UPDATE product_templates SET status = 'draft' WHERE id = ?").bind(draft).run();
	try {
		assert.equal((await request(path, { materialType: careMaterial, styleId: draft })).status, 404);
		const { status, data: bundle } = await request(path, { materialType: careMaterial });
		assert.equal(status, 201);
		const added = bundle.items.find((item) => item.id === bundle.addedItemId);
		assert.equal(added.templateId, null);
		assert.equal(added.params.templateId, care);
	} finally {
		await db.prepare("UPDATE product_templates SET status = 'published' WHERE id = ?").bind(draft).run();
	}

	const custom = await createCustom(sizeMaterial);
	const { data: blank } = await request(`projects/${custom.project.id}/items`, { materialType: careMaterial });
	const added = blank.items.find((item) => item.id === blank.addedItemId);
	assert.equal(added.templateId, null);
	assert.equal(added.source, "custom");
});

test("仍用旧类型 ID 的既有主唛占用同一个槽位", async () => {
	const created = await createCustom("single_end_main_label");
	await db.prepare("UPDATE design_items SET material_type = 'hangtag' WHERE id = ?")
		.bind(created.firstItem.id).run();
	const result = await request(`projects/${created.project.id}/items`, {
		materialType: "double_end_main_label",
		styleId: doubleMain,
	});
	assert.equal(result.status, 409);
});

test("并发添加两种主唛只有一项成功，不同角色并发不会共用顺序", async () => {
	const created = await createCustom(sizeMaterial);
	const path = `projects/${created.project.id}/items`;
	const [first, second, third] = await Promise.all([
		request(path, { materialType: "double_end_main_label", styleId: doubleMain }),
		request(path, { materialType: "single_end_main_label", styleId: singleMain }),
		request(path, { materialType: careMaterial, styleId: care }),
	]);
	assert.deepEqual([first.status, second.status].sort(), [201, 409]);
	assert.equal(third.status, 201);
	const { data: bundle } = await request(`projects/${created.project.id}`);
	assert.deepEqual(bundle.items.map((item) => item.sortOrder), [0, 1, 2]);
	assert.equal(bundle.items.filter((item) => item.materialType.includes("_main_")).length, 1);
	for (const result of [first, second, third].filter((result) => result.status === 201)) {
		assert.ok(bundle.items.some((item) => item.id === result.data.addedItemId));
	}
});

test("主唛改稿与补两件并发后，读取仍能得到各自内容及原生产尺寸", async () => {
	const fromDetail = await request("projects/from-detail", { sourceStyleId: doubleMain });
	assert.equal(fromDetail.status, 201);
	const { project, firstItem } = fromDetail.data;
	const projectPath = `projects/${project.id}`;
	const [editMain, addSize, addCare] = await Promise.all([
		request(`${projectPath}/items/${firstItem.id}/content`, {
			content: { ...firstItem.content, logoText: "主唛最后改稿" },
		}, "PATCH"),
		request(`${projectPath}/items`, { materialType: sizeMaterial, styleId: size }),
		request(`${projectPath}/items`, { materialType: careMaterial, styleId: care }),
	]);
	assert.equal(editMain.status, 200);
	assert.equal(addSize.status, 201);
	assert.equal(addCare.status, 201);
	const current = (await request(projectPath)).data;
	const main = current.items.find((row) => row.id === firstItem.id);
	const sizeItem = current.items.find((row) => row.id === addSize.data.addedItemId);
	assert.equal(main.content.logoText, "主唛最后改稿");
	for (const key of ["finishedWidthMm", "finishedHeightMm", "expandedWidthMm", "expandedHeightMm", "foldMethod", "sewPlacement"]) {
		assert.equal(main.params[key], firstItem.params[key], key);
	}
	await request(`${projectPath}/items/${sizeItem.id}/content`, {
		content: { ...sizeItem.content, sizeLabel: "XL" },
	}, "PATCH");
	const after = (await request(projectPath)).data;
	assert.equal(after.items.length, 3);
	assert.equal(after.items.find((row) => row.id === firstItem.id).content.logoText, "主唛最后改稿");
	assert.equal(after.items.find((row) => row.id === sizeItem.id).content.sizeLabel, "XL");
	assert.equal(after.items.find((row) => row.id === addCare.data.addedItemId).content.sizeLabel, "");
});

test("当前两端折的可印区无法确认时只禁该件 SVG，源规格与旧导出保持不变", async () => {
	for (const styleId of [doubleMain, "tpl-double-end-vintage"]) {
		const { data: { detail } } = await request(`catalog/styles/${styleId}/detail`);
		assert.deepEqual(
			[detail.itemDefaults.finishedWidthMm, detail.itemDefaults.finishedHeightMm, detail.itemDefaults.foldBackMm],
			[50, 18, 6],
		);
		assert.deepEqual(
			[detail.itemDefaults.expandedWidthMm, detail.itemDefaults.expandedHeightMm],
			[53, 19],
		);
		assert.equal(detail.itemDefaults.wovenTaxonomy.wovenFoldMethod, "end_fold");
	}
	const originalRow = await db
		.prepare("SELECT default_size, sewing_spec_json FROM product_templates WHERE id = ?")
		.bind(doubleMain)
		.first();
	const originalPreset = await db
		.prepare("SELECT id, display_size FROM parameter_presets WHERE template_id = ? AND is_default = 1")
		.bind(doubleMain)
		.first();
	const originalSpec = JSON.parse(originalRow.sewing_spec_json);
	await db
		.prepare("UPDATE product_templates SET default_size = ?, sewing_spec_json = ? WHERE id = ?")
		.bind(
			"12×50mm",
			JSON.stringify({ ...originalSpec, finishedWidthMm: 12, finishedHeightMm: 50, foldBackMm: 6, sizePresets: [{ label: "12×50", widthMm: 12, heightMm: 50 }] }),
			doubleMain,
		)
		.run();
	if (originalPreset) {
		await db
			.prepare("UPDATE parameter_presets SET display_size = ? WHERE id = ?")
			.bind("12×50mm", originalPreset.id)
			.run();
	}
	try {
		const { data: created } = await select(doubleMain, size, care);
		const path = `projects/${created.project.id}`;
		const { data: bundle } = await request(path);
		assert.deepEqual(
			[bundle.items[0].params.expandedWidthMm, bundle.items[0].params.expandedHeightMm],
			[24, 50],
		);
		assert.equal((await request(`${path}/items/${bundle.items[0].id}/artwork.svg`)).status, 422);
		const wash = bundle.items[2];
		assert.equal((await request(`${path}/items/${wash.id}/content`, {
			content: { composition: "100% 棉", careTextZh: "最高洗涤温度 40℃", careSymbols: ["wash_40"] },
		}, "PATCH")).status, 200);
		for (const item of bundle.items.slice(1)) {
			const response = await request(`${path}/items/${item.id}/artwork.svg`);
			assert.equal(response.status, 200);
			assert.match(response.data,
				new RegExp(`width="${item.params.finishedWidthMm}mm" height="${item.params.finishedHeightMm}mm"`));
		}
		assert.equal((await request(`${path}/export`)).data.version, 1);
		assert.equal((await request(`${path}/work-orders`)).data.materials.length, 3);
	} finally {
		await db
			.prepare("UPDATE product_templates SET default_size = ?, sewing_spec_json = ? WHERE id = ?")
			.bind(originalRow.default_size, originalRow.sewing_spec_json, doubleMain)
			.run();
		if (originalPreset) {
			await db
				.prepare("UPDATE parameter_presets SET display_size = ? WHERE id = ?")
				.bind(originalPreset.display_size, originalPreset.id)
				.run();
		}
	}
});

test("洗标交付门禁不阻止保存、旧工单/JSON 读取和其他标种 SVG", async () => {
	const { data: created } = await select(singleMain, size, care);
	const path = `projects/${created.project.id}`;
	const { data: { items: [main, sizeItem, wash] } } = await request(path);
	const washPath = `${path}/items/${wash.id}`;
	for (const content of [
		{ composition: " \t　 " },
		{ composition: wash.content.companyPresetContent.composition, careCompositionEntered: true },
		{ composition: "100% 棉", dismissedCanvasElementKeys: ["composition"] },
	]) {
		assert.equal((await request(`${washPath}/content`, { content }, "PATCH")).status, 200);
		assert.deepEqual(await request(`${washPath}/artwork.svg`), {
			status: 422, data: { error: "wash_label_composition_required", itemIds: [wash.id] },
		});
		assert.deepEqual(await request(`${path}/submit`, { confirmQuote: true }), {
			status: 422, data: { error: "wash_label_composition_required", itemIds: [wash.id] },
		});
	}
	assert.equal((await request(`${path}/submit`, { confirmQuote: false })).status, 200);
	await db.prepare("UPDATE projects SET status = 'pending_confirm' WHERE id = ?").bind(created.project.id).run();
	assert.equal((await request(`${path}/work-orders`)).data.materials.length, 3);
	assert.equal((await request(`${path}/export`)).data.version, 1);
	for (const item of [main, sizeItem]) {
		assert.equal((await request(`${path}/items/${item.id}/artwork.svg`)).status, 200);
	}
});

test("历史手填的非预设成分可导出，工单仍经过已有生产风控", async () => {
	const { data: { project, firstItem } } = await request("projects/from-detail", { sourceStyleId: care });
	const base = `projects/${project.id}`;
	const itemPath = `${base}/items/${firstItem.id}`;
	const composition = "50% 棉；50% 天丝";
	assert.equal((await request(`${itemPath}/content`, {
		content: { composition, careTextZh: "冷水手洗", careSymbols: ["hand_wash"] },
	}, "PATCH")).status, 200);
	const artwork = await request(`${itemPath}/artwork.svg`);
	assert.equal(artwork.status, 200);
	assert.match(artwork.data, /data-element="composition"/);
	assert.match(artwork.data, /data-element="careSymbols"/);
	assert.equal((await request(`${base}/submit`, { confirmQuote: true })).data.error, "quote_not_lockable");
	assert.equal((await request(itemPath, {
		params: {
			quantity: Math.max(firstItem.params.moq, firstItem.params.quantity),
			paramConfirmations: { material: true, process: true, dimensions: true, sewPlacement: true },
		},
	}, "PATCH")).status, 200);
	const raced = await request(`${base}/submit`, { confirmQuote: true }, "POST", {
		"x-test-clear-composition-before-submit": firstItem.id,
	});
	assert.deepEqual(raced, { status: 409, data: { error: "project_changed_during_submit" } });
	assert.equal((await request(base)).data.project.status, "draft");
	assert.equal((await request(`${itemPath}/artwork.svg`)).status, 422);
	assert.equal((await request(`${itemPath}/content`, { content: { composition } }, "PATCH")).status, 200);
	const submitted = await request(`${base}/submit`, { confirmQuote: true });
	assert.equal(submitted.status, 200, JSON.stringify(submitted.data));
	assert.equal(submitted.data.project.status, "pending_confirm");
});

test("同项目两张洗标各自独立：不同温度、相同警示合法，只有冲突件拦 SVG 和新工单", async () => {
	const { data: { project, firstItem: first } } = await request("projects/from-detail", { sourceStyleId: care });
	const { data: { firstItem: second } } = await request("projects/from-detail", { sourceStyleId: "tpl-care-bilingual-minimal" });
	// 多张洗标的历史数据：不改变工作台当前按标种添加的规则。
	await db.prepare("UPDATE design_items SET project_id = ?, sort_order = 1 WHERE id = ?").bind(project.id, second.id).run();
	const base = `projects/${project.id}`;
	const firstPath = `${base}/items/${first.id}`;
	const secondPath = `${base}/items/${second.id}`;
	for (const [item, path, temp] of [[first, firstPath, 30], [second, secondPath, 40]]) {
		assert.equal((await request(path, { params: {
			quantity: Math.max(item.params.moq, item.params.quantity),
			paramConfirmations: { material: true, process: true, dimensions: true, sewPlacement: true },
		} }, "PATCH")).status, 200);
		assert.equal((await request(`${path}/content`, { content: {
			composition: "100% 棉",
			careTextZh: `最高洗涤温度 ${temp}℃；不可滚筒烘干；悬挂晾干`,
			careSymbols: [`wash_${temp}`, "no_tumble", "line_dry", "no_wring"],
		} }, "PATCH")).status, 200);
		assert.equal((await request(`${path}/artwork.svg`)).status, 200);
	}
	assert.equal((await request(`${base}/submit`, { confirmQuote: true })).status, 200);
	const conflicting = {
		careTextZh: "最高洗涤温度 30℃；不可漂白；禁止漂白",
		presetIconSlotIds: ["temperature", "duplicate"],
		presetIconBySlot: { temperature: "care_wash_40", duplicate: "care_no_tumble" },
	};
	assert.equal((await request(`${firstPath}/content`, { content: conflicting }, "PATCH")).status, 200);
	const invalid = await request(`${firstPath}/artwork.svg`);
	assert.equal(invalid.status, 422);
	assert.equal(invalid.data.error, "wash_label_care_invalid");
	assert.deepEqual(invalid.data.items.map(({ itemId }) => itemId), [first.id]);
	const messages = invalid.data.items[0].issues.map(({ message }) => message).join(" ");
	assert.match(messages, /30°.*40°|40°.*30°/);
	assert.match(messages, /滚筒烘干.*重复/);
	assert.match(messages, /不可漂白.*禁止漂白.*重复/);
	assert.equal((await request(`${secondPath}/artwork.svg`)).status, 200);
	assert.deepEqual((await request(`${base}/submit`, { confirmQuote: true })).data, invalid.data);
	assert.equal((await request(`${base}/work-orders`)).status, 200);
	assert.equal((await request(`${base}/export`)).status, 200);
	assert.equal((await request(base)).data.items[0].content.careTextZh, conflicting.careTextZh);
});

test("通过 Worker 上传的标内 PNG 随该件 SVG 内嵌，不使用外部图片地址", async () => {
	const fromDetail = await request("projects/from-detail", { sourceStyleId: singleMain });
	assert.equal(fromDetail.status, 201);
	const { project, firstItem } = fromDetail.data;
	const path = `projects/${project.id}/items/${firstItem.id}`;
	const png = Buffer.from(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=",
		"base64",
	);
	const form = new FormData();
	form.set("file", new File([png], "logo.png", { type: "image/png" }));
	const multipart = new Request(`http://local.test/api/${path}/param-images/logoGraphic`, {
		method: "POST", body: form,
	});
	const uploaded = await worker.dispatchFetch(multipart.url, {
		method: multipart.method, headers: multipart.headers, body: await multipart.arrayBuffer(),
	});
	assert.equal(uploaded.status, 200, await uploaded.text());
	const response = await worker.dispatchFetch(`http://local.test/api/${path}/artwork.svg`);
	assert.equal(response.status, 200);
	assert.match(response.headers.get("X-LabelsKit-Artwork-Warnings"), /raster_image/);
	const svg = await response.text();
	assert.match(svg, /xlink:href="data:image\/png;base64,iVBOR/u);
	assert.doesNotMatch(svg, /<image[^>]+(?:https?:\/\/|\/api\/)/u);
});

test("不同字段独立原子保存，迟到的旧版本不能覆盖新稿", async () => {
	const { data: created } = await request("projects/from-detail", { sourceStyleId: singleMain });
	const project = `projects/${created.project.id}`;
	const { data: initial } = await request(project);
	const item = initial.items[0];
	const path = `${project}/items/${item.id}`;
	assert.ok(item.saveVersions.content && item.saveVersions.params);
	const [content, params] = await Promise.all([
		request(`${path}/content`, {
			content: { logoText: "较新的版本" }, expectedVersion: item.saveVersions.content,
		}, "PATCH"),
		request(path, { params: { quantity: 804 }, expectedVersion: item.saveVersions.params }, "PATCH"),
	]);
	assert.equal(content.status, 200);
	assert.equal(params.status, 200);
	const delayed = await request(`${path}/content`, {
		content: { logoText: "迟到的旧内容" }, expectedVersion: item.saveVersions.content,
	}, "PATCH");
	assert.equal(delayed.status, 409);
	assert.equal(delayed.data.error, "item_save_conflict");
	const { data: final } = await request(project);
	assert.equal(final.items[0].content.logoText, "较新的版本");
	assert.equal(final.items[0].params.quantity, 804);
	assert.equal(final.items[0].params.finishedWidthMm, item.params.finishedWidthMm);
	assert.ok(!("_workbenchWriteId" in final.items[0].params));
	assert.ok(!("_workbenchWriteId" in final.items[0].content));
});

test("DELETE /api/projects/:projectId/items/:itemId 支持移除配套物料并保护最后一件", async () => {
	const { data: created } = await request("projects/from-detail", { sourceStyleId: singleMain });
	assert.equal(created.project?.id ? 201 : 500, 201);
	const projectPath = `projects/${created.project.id}`;
	const added = await request(`${projectPath}/items`, {
		materialType: "single_end_size_label",
		styleId: size,
	});
	assert.equal(added.status, 201);
	assert.equal(added.data.items.length, 2);

	const del = async (itemId) => {
		const res = await worker.dispatchFetch(`http://local.test/api/${projectPath}/items/${itemId}`, {
			method: "DELETE",
		});
		return { status: res.status, data: await res.json() };
	};

	const missing = await del("non-existent-id");
	assert.equal(missing.status, 404);
	assert.equal(missing.data.error, "item_not_found");

	const removed = await del(added.data.addedItemId);
	assert.equal(removed.status, 200);
	assert.equal(removed.data.items.length, 1);

	const lastId = removed.data.items[0].id;
	const blocked = await del(lastId);
	assert.equal(blocked.status, 400);
	assert.equal(blocked.data.error, "cannot_remove_last_item");

	const after = await request(projectPath);
	assert.equal(after.data.items.length, 1);
	assert.equal(after.data.items[0].id, lastId);
});
