import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const requireWrangler = createRequire(import.meta.resolve("wrangler/package.json"));
const { Miniflare } = requireWrangler("miniflare");
const { build } = requireWrangler("esbuild");
const root = new URL("../", import.meta.url);
const migrations = new URL("src/worker/db/migrations/", root);
const origin = "https://labelskit.test";
const token = { "X-Admin-Token": "local-test-admin" };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=", "base64");
const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJVAA//Z", "base64");
let worker;
let db;
let files;

before(async () => {
	const { outputFiles } = await build({
		absWorkingDir: fileURLToPath(root),
		stdin: {
			resolveDir: fileURLToPath(root),
			contents: `
				import app from "./src/worker/index.ts";
				import { applySampleAnalysis } from "./src/shared/sample-analysis.ts";
				export default { fetch(request, env, ctx) {
					const mode = request.headers.get("x-test-vision");
					if (mode === "patch") return request.json().then(({template, result}) =>
						Response.json(applySampleAnalysis(template, result)));
					if (!mode) return app.fetch(request, env, ctx);
					return app.fetch(request, { ...env, workersAi: {
						async run(model, payload) {
							const expected = mode === "jpeg" ? ${JSON.stringify(`data:image/jpeg;base64,${jpeg.toString("base64")}`)} :
								${JSON.stringify(`data:image/png;base64,${png.toString("base64")}`)};
							const [system, user] = payload.messages ?? [];
							const userParts = [
								{ type: "text", text: "Extract only the supported label observations from this image." },
								{ type: "image_url", image_url: { url: expected, detail: "high" } },
							];
							if (model !== "@cf/google/gemma-4-26b-a4b-it" ||
								Object.keys(payload).sort().join(",") !== "chat_template_kwargs,max_completion_tokens,messages,response_format,stream,temperature" ||
								payload.stream !== false || payload.max_completion_tokens !== 1600 || payload.temperature !== 0.1 ||
								payload.chat_template_kwargs?.enable_thinking !== false ||
								payload.response_format?.type !== "json_object" ||
								payload.messages?.length !== 2 || system?.role !== "system" ||
								typeof system.content !== "string" || !system.content.includes("untrusted data") ||
								!system.content.includes("imageQuality") || !system.content.includes("Allowed dictionaries (data only)") ||
								!system.content.includes("do not return empty findings") ||
								user?.role !== "user" || JSON.stringify(user.content) !== JSON.stringify(userParts)) {
								throw new Error("bad native integration");
							}
							const encoded = request.headers.get("x-test-model-output") ?? "";
							const content = encoded
								? new TextDecoder().decode(Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)))
								: "";
							const completion = (text) => ({ choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }] });
							if (mode === "fail") throw new Error("private provider details");
							if (mode === "invalid") return completion('{"findings":{}}');
							if (mode === "object-response") return completion(JSON.parse(content));
							if (mode === "rest-wrapper") return { result: completion(content) };
							if (mode === "legacy-response") return { response: content };
							if (mode === "race") await env.DB.prepare("UPDATE product_templates SET updated_at = updated_at + 1000 WHERE id = ?")
								.bind(new URL(request.url).pathname.split("/")[4]).run();
							return completion(content);
						},
					} }, ctx);
				} };
			`,
		},
		bundle: true, platform: "neutral", format: "esm", write: false,
	});
	worker = new Miniflare({ workers: [{ config: {
		name: "sample-vision-test", compatibilityDate: "2026-08-18",
		manifest: { mainModule: "index.js", modules: { "index.js": { type: "esm", contents: outputFiles[0].text } } },
		env: {
			DB: { type: "d1", id: "sample-vision-test" },
			FILES: { type: "r2", name: "sample-vision-test" },
			APP_ENV: { type: "text", value: "staging" },
			ADMIN_TOKEN: { type: "text", value: token["X-Admin-Token"] },
		},
	} }] });
	db = await worker.getD1Database("DB");
	files = await worker.getR2Bucket("FILES");
	for (const migration of (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort()) {
		const sql = await readFile(new URL(migration, migrations), "utf8");
		await db.batch(sql.split("--> statement-breakpoint").map((part) => part.trim())
			.filter(Boolean).map((part) => db.prepare(part)));
	}
	await api("/api/admin/templates");
});

after(async () => worker?.dispose());

async function api(path, body, method = body === undefined ? "GET" : "POST", headers = token) {
	const response = await worker.dispatchFetch(origin + path, {
		method, headers: { "Content-Type": "application/json", ...headers },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	return { status: response.status, headers: response.headers, data: response.headers.get("Content-Type")?.includes("json")
		? await response.json() : Buffer.from(await response.arrayBuffer()) };
}

async function draft(name) {
	const result = await api("/api/admin/templates", {
		name, materialType: "double_end_main_label", defaultMaterial: "手工名称", referencePriceCents: 50,
	});
	assert.equal(result.status, 201, JSON.stringify(result.data));
	return result.data.template;
}

const asset = (t) => t.sewingSpec.diagramAssetKeys.physicalReference;
const pathFor = (id) => `/api/admin/templates/${id}`;
const publicFile = (key) => `/api/files/${encodeURIComponent(key)}`;
const preview = (id, key) => `${pathFor(id)}/physical-case-image?key=${encodeURIComponent(key)}`;
const visible = (value) => ({ value, source: "visible" });
const ocr = (value) => ({ value, source: "ocr" });
const inferred = (value) => ({ value, source: "inferred" });
const mm = (value) => ({ ...ocr(value), annotation: `${value} mm` });
const frame = (findings, extra = {}) => ({ imageQuality: "usable", findings, ...extra });

async function upload(id, data = png, type = "image/png") {
	const form = new FormData();
	form.set("file", new File([data], "sample.png", { type }));
	const req = new Request(`${origin}${pathFor(id)}/physical-case-image`, { method: "POST", headers: token, body: form });
	const response = await worker.dispatchFetch(req.url, { method: req.method, headers: req.headers, body: await req.arrayBuffer() });
	assert.equal(response.status, 200);
	return (await response.json()).template;
}

function analyze(id, key, output, mode = "ok", headers = token) {
	const vision = mode ? {
		"x-test-vision": mode,
		"x-test-model-output": Buffer.from(JSON.stringify(output ?? {}), "utf8").toString("base64"),
	} : {};
	return api(`${pathFor(id)}/physical-case-analysis`, { assetKey: key }, "POST", { ...headers, ...vision });
}

test("Gemma 4 同步消息用文字和 R2 的 PNG/JPEG data URL，只消费 choices.message.content", async () => {
	const draftRow = await draft("原生视觉契约");
	const p = await upload(draftRow.id);
	const output = frame({ labelKind: visible("main") });
	const pngResult = await analyze(p.id, asset(p), output);
	assert.equal(pngResult.status, 200);
	assert.deepEqual(pngResult.data.findings.labelKind, visible("main"));
	for (const mode of ["rest-wrapper", "legacy-response", "object-response"]) {
		const result = await analyze(p.id, asset(p), output, mode);
		assert.equal(result.status, 502);
		assert.equal(result.data.error, "sample_ai_invalid_result");
	}
	const j = await upload(p.id, jpeg, "image/jpeg");
	const jpegResult = await analyze(j.id, asset(j), output, "jpeg");
	assert.equal(jpegResult.status, 200);
	assert.deepEqual(jpegResult.data.findings, pngResult.data.findings);
	const external = await analyze(j.id, "https://example.test/other.jpg", output, "jpeg");
	assert.equal(external.data.error, "sample_image_mismatch");
	const injectedUrl = await api(`${pathFor(j.id)}/physical-case-analysis`, {
		assetKey: asset(j), image_url: "https://example.test/other.jpg",
	}, "POST", { ...token, "x-test-vision": "jpeg", "x-test-model-output": Buffer.from(JSON.stringify(output), "utf8").toString("base64") });
	assert.equal(injectedUrl.status, 200); // The strict stub still saw the exact R2 JPEG, not the supplied URL.
	const mismatched = await upload(p.id, jpeg, "image/png");
	assert.equal((await analyze(p.id, asset(mismatched), output)).data.error, "sample_image_unsupported");
	const oversized = await upload(p.id, Buffer.concat([png, Buffer.alloc(4 * 1024 * 1024)]));
	assert.equal((await analyze(p.id, asset(oversized), output)).data.error, "sample_image_unsupported");
});

test("只有管理员能预览和解析当前所属图片；上传替换后旧键失效", async () => {
	const a = await upload((await draft("样片权限 A")).id);
	const b = await upload((await draft("样片权限 B")).id);
	assert.equal((await api(preview(a.id, asset(a)), undefined, "GET", {})).status, 401);
	assert.equal((await api(preview(a.id, asset(b)))).status, 404);
	assert.deepEqual((await api(preview(a.id, asset(a)))).data, png);
	assert.equal((await api(publicFile(asset(a)))).status, 404);
	assert.equal((await analyze(a.id, asset(a), {}, "fail", {})).status, 401);
	assert.equal((await analyze(a.id, asset(b), {}, "fail")).data.error, "sample_image_mismatch");
	const replacement = await upload(a.id);
	assert.notEqual(asset(a), asset(replacement));
	assert.equal((await analyze(a.id, asset(a), {}, "fail")).data.error, "sample_image_mismatch");
	await files.delete(asset(replacement));
	assert.equal((await analyze(a.id, asset(replacement), {}, "fail")).data.error, "sample_image_missing");
});

test("未配置、模型错误、无结果、假图片和迟到结果不改变草稿", async () => {
	const a = await upload((await draft("样片错误重试")).id);
	assert.equal((await analyze(a.id, asset(a), {}, null)).data.error, "sample_ai_not_configured");
	assert.equal((await analyze(a.id, asset(a), {}, "fail")).data.error, "sample_ai_failed");
	assert.equal((await analyze(a.id, asset(a), {}, "invalid")).data.error, "sample_ai_invalid_result");
	const unclear = await analyze(a.id, asset(a), frame({ labelKind: visible("care") }, { imageQuality: "unclear" }));
	assert.deepEqual(unclear.data.findings, {});
	assert.deepEqual((await api(pathFor(a.id))).data.template, a);
	const bad = await upload(a.id, Buffer.from("not an image"));
	assert.equal((await analyze(a.id, asset(bad), {}, "fail")).data.error, "sample_image_unsupported");
	const valid = await upload(a.id);
	assert.equal((await analyze(a.id, asset(valid), frame({}), "race")).data.error, "sample_draft_changed");
	assert.equal((await analyze(a.id, asset(valid), frame({ labelKind: visible("main") }))).status, 200);
});

test("校验四类缝制类型、在用材质、可见图标和明确毫米；未知值不写入", async () => {
	const a = await upload((await draft("样片覆盖分类")).id);
	const draftMat = await api("/api/admin/materials", {
		name: "仅草稿中的材质", compatibleProductTypes: ["single_end_care_label"],
	});
	for (const [labelKind, fixMethod, targetMaterialType] of [
		["main", "double_end_sew", "double_end_main_label"],
		["main", "top_sew", "single_end_main_label"],
		["main", "left_end_sew", "single_end_main_label"],
		["main", "right_end_sew", "single_end_main_label"],
		["main", "bottom_sew", "single_end_main_label"],
		["size", "top_sew", "single_end_size_label"],
		["care", "top_sew", "single_end_care_label"],
	]) {
		const result = await analyze(a.id, asset(a), frame({
			labelKind: inferred(labelKind), fixMethod: visible(fixMethod),
			material: inferred("mat-satin-label"),
			wovenFoldMethod: inferred("center_fold"),
			installPlacement: visible("side_seam"),
			foldBackMm: mm(8),
			finishedHeightMm: ocr(51), finishedWidthMm: mm(999),
			composition: inferred("100% Cotton"),
			iconIds: visible(labelKind === "care"
				? ["registered_mark", "care_wash_30", "fake", "registered_mark"]
				: ["registered_mark", "fake", "registered_mark"]),
		}));
		assert.equal(result.status, 200, JSON.stringify(result.data));
		assert.equal(result.data.targetMaterialType, targetMaterialType);
		assert.equal(result.data.findings.material.value.id, "mat-satin-label");
		assert.equal(result.data.findings.labelKind.source, "inferred");
		assert.deepEqual(result.data.findings.iconIds.value, labelKind === "care" ? ["care_wash_30"] : ["registered_mark"]);
		for (const key of ["installPlacement", "foldBackMm", "finishedHeightMm", "finishedWidthMm", "composition", "wovenFoldMethod"]) {
			assert.ok(!(key in result.data.findings), key);
		}
	}
	const result = await analyze(a.id, asset(a), frame({
		labelKind: { value: "care", source: "very_confident" }, material: inferred(draftMat.data.material.id),
		fixMethod: visible("glue"), iconIds: inferred(["registered_mark"]), printedText: { source: "ocr", value: 3 },
	}));
	assert.deepEqual(result.data.findings, {});
});

test("确认、保存、人工更正后才发布；预览与建项写入 companyPreset，客户字段仍空", async () => {
	const a = await upload((await draft("样片确认发布")).id);
	const draftPart = pathFor(a.id);
	const { data: result } = await analyze(a.id, asset(a), frame({
		labelKind: visible("care"), fixMethod: visible("top_sew"), wovenFoldMethod: visible("center_fold"),
		installPlacement: visible("side_seam"),
		material: inferred("mat-satin-label"), finishedWidthMm: mm(22.5), finishedHeightMm: mm(60.5),
		foldBackMm: mm(8.5), composition: ocr("100% Cotton"), printedText: ocr("SAMPLE TEXT ONLY"),
		iconIds: visible(["care_wash_30", "registered_mark"]),
	}, { attachedToGarment: true }));
	assert.equal((await api(draftPart)).data.template.materialType, "double_end_main_label");
	assert.equal((await api(`/api/catalog/styles/${a.id}/detail`)).status, 404);
	const { data: patch } = await api("/test/apply", { template: a, result }, "POST", { "x-test-vision": "patch" });
	const { data: withManualNote } = await api("/test/apply", {
		template: { ...a, defaultSewPlacement: "避开包边，工厂已确认", sewingSpec: { ...a.sewingSpec, sewPlacement: "避开包边，工厂已确认" } },
		result,
	}, "POST", { "x-test-vision": "patch" });
	assert.equal(withManualNote.defaultSewPlacement, undefined);
	assert.equal(withManualNote.sewingSpec.sewPlacement, "避开包边，工厂已确认");
	const guard = { assetKey: result.assetKey, templateUpdatedAt: result.templateUpdatedAt };
	assert.equal(patch.sewingSpec.foldBackMm, 8.5);
	assert.equal(patch.sewingSpec.installPlacement, "side_seam");
	assert.equal(patch.sewingSpec.seamAllowanceMm, a.sewingSpec.seamAllowanceMm);
	const saved = await api(draftPart, {
		...patch, sampleDraftGuard: guard,
		sewingSpec: { ...patch.sewingSpec, sampleReference: { ...patch.sewingSpec.sampleReference, printedText: "人工复核印字" } },
	}, "PATCH");
	assert.equal(saved.status, 200, JSON.stringify(saved.data));
	assert.equal(saved.data.template.status, "draft");
	assert.equal(saved.data.template.sewingSpec.sampleReference.printedText, "人工复核印字");
	assert.equal((await api(draftPart, { ...patch, sampleDraftGuard: guard }, "PATCH")).status, 409);
	assert.equal((await api(publicFile(asset(a)))).status, 404);
	assert.equal((await api(`${draftPart}/publish`, {})).status, 200);
	assert.equal((await analyze(a.id, asset(a), {}, "fail")).data.error, "sample_draft_required");
	assert.equal((await api(publicFile(asset(a)), undefined, "GET", {})).status, 200);
	const { data: { style, detail } } = await api(`/api/catalog/styles/${a.id}/detail`);
	assert.equal(detail.itemDefaults.physicalCaseAssetKey, asset(a));
	assert.equal(detail.itemDefaults.finishedWidthMm, 22.5);
	assert.equal(detail.itemDefaults.finishedHeightMm, 60.5);
	assert.equal(detail.itemDefaults.wovenTaxonomy.labelKind, "care");
	assert.equal(detail.itemDefaults.wovenTaxonomy.installPlacement, "side_seam");
	assert.equal(detail.itemDefaults.sewPlacement, "侧缝标");
	assert.ok(detail.itemDefaults.blankLabelSizePresets.some((size) => size.widthMm === 22.5));
	assert.equal(style.facePreview.composition, "100% Cotton");
	assert.ok(style.facePreview.careTextZh?.includes("40℃"));
	assert.equal(style.facePreview.logoText, "");
	assert.deepEqual(style.facePreview.careSymbols, ["wash_30"]);
	const { data: project } = await api("/api/projects/from-detail", { sourceStyleId: a.id });
	const { data: bundle } = await api(`/api/projects/${project.project.id}`);
	const itemContent = bundle.items[0].content;
	assert.equal(itemContent.composition, "");
	assert.equal(itemContent.careTextZh, "");
	assert.deepEqual(itemContent.careSymbols, []);
	assert.equal(itemContent.companyPresetContent.composition, "100% Cotton");
	assert.equal(
		itemContent.companyPresetContent.careTextZh,
		style.facePreview.careTextZh,
	);
	assert.deepEqual(itemContent.companyPresetContent.careSymbols, ["wash_30"]);
	const publishedGuard = { assetKey: asset(a), templateUpdatedAt: (await api(draftPart)).data.template.updatedAt };
	assert.equal((await api(draftPart, { ...patch, sampleDraftGuard: publishedGuard }, "PATCH")).data.error, "sample_draft_changed");

	await api(`${draftPart}/unpublish`, {});
	const next = await upload(a.id);
	assert.equal((await api(publicFile(asset(next)), undefined, "GET", {})).status, 404);
	assert.equal((await api(publicFile(asset(a)), undefined, "GET", {})).status, 200);
	const legacyKey = `blank-labels/${a.id}/physical-case/00000000-0000-0000-0000-000000000001-legacy.png`;
	await files.put(legacyKey, png, { httpMetadata: { contentType: "image/png" } });
	assert.equal((await api(publicFile(legacyKey), undefined, "GET", {})).status, 200);
});

const careSamplePrint = [
	"成分 92%人棉 8%氨纶",
	"等级：合格品",
	"执行标准：GB/T22849-2024",
	"安全类别：GB18401-2010(B)类",
	"直接接触皮肤的产品",
	"MADE IN CHINA",
	"洗涤说明",
	"最高洗涤温度30℃",
	"不可漂白",
	"平摊晾干",
	"熨斗底板最高温度110℃",
	"常规干洗",
].join("\n");

test("洗水标印字纠正误判主唛，护理符号对上目录，未见尺寸和安装位置不写入", async () => {
	const a = await upload((await draft("洗水标实样纠错")).id);
	const result = await analyze(a.id, asset(a), frame({
		labelKind: inferred("main"),
		material: inferred("mat-damask-woven"),
		wovenFoldMethod: visible("end_fold"),
		fixMethod: visible("four_side_sew"),
		installPlacement: visible("back_neck"),
		finishedWidthMm: ocr(12),
		finishedHeightMm: { value: 50, source: "ocr", annotation: "约 50" },
		foldBackMm: ocr(6),
		seamAllowanceMm: ocr(8),
		printedText: ocr(careSamplePrint),
		composition: ocr("92%人棉 8%氨纶"),
		iconIds: visible(["registered_mark", "line_horizontal", "line_vertical", "line_dotted"]),
	}));
	assert.equal(result.status, 200, JSON.stringify(result.data));
	assert.equal(result.data.findings.labelKind.value, "care");
	assert.equal(result.data.targetMaterialType, "single_end_care_label");
	assert.equal(result.data.findings.printedText.value, careSamplePrint);
	assert.equal(result.data.findings.composition.value, "92%人棉 8%氨纶");
	assert.deepEqual(result.data.findings.iconIds.value, [
		"care_wash_30", "care_no_bleach", "care_lay_flat", "care_iron_low", "care_dryclean_P",
	]);
	assert.equal(result.data.findings.fixMethod.value, "four_side_sew");
	assert.equal(result.data.findings.material.source, "inferred");
	for (const key of ["installPlacement", "finishedWidthMm", "finishedHeightMm", "foldBackMm", "seamAllowanceMm"]) {
		assert.ok(!(key in result.data.findings), key);
	}
	const main = await analyze(a.id, asset(a), frame({
		labelKind: visible("main"),
		printedText: ocr("YOUR BRAND"),
		iconIds: visible(["registered_mark", "care_wash_30", "line_horizontal"]),
	}));
	assert.equal(main.data.findings.labelKind.value, "care");
	assert.deepEqual(main.data.findings.iconIds.value, ["care_wash_30"]);
	const brand = await analyze(a.id, asset(a), frame({
		labelKind: visible("main"),
		printedText: ocr("YOUR BRAND"),
		iconIds: visible(["registered_mark", "line_horizontal"]),
	}));
	assert.equal(brand.data.findings.labelKind.value, "main");
	assert.equal(brand.data.targetMaterialType, "double_end_main_label");
	assert.deepEqual(brand.data.findings.iconIds.value, ["registered_mark", "line_horizontal"]);
	assert.ok(!("composition" in brand.data.findings));
});

test("可读印字即使被标成 unclear 或缺少包装也保留；没有印字的 unclear 仍为空", async () => {
	const a = await upload((await draft("样片空结果恢复")).id);
	const unclearText = await analyze(a.id, asset(a), frame({
		labelKind: "care",
		printedText: careSamplePrint,
		composition: "92%人棉 8%氨纶",
		iconIds: ["care_wash_30"],
		finishedWidthMm: mm(12),
		installPlacement: visible("back_neck"),
		material: "mat-damask-woven",
	}, { imageQuality: "Unclear" }));
	assert.equal(unclearText.status, 200, JSON.stringify(unclearText.data));
	assert.equal(unclearText.data.findings.labelKind.value, "care");
	assert.equal(unclearText.data.findings.printedText.value, careSamplePrint);
	assert.equal(unclearText.data.findings.composition.value, "92%人棉 8%氨纶");
	assert.deepEqual(unclearText.data.findings.iconIds.value, [
		"care_wash_30", "care_no_bleach", "care_lay_flat", "care_iron_low", "care_dryclean_P",
	]);
	for (const key of ["finishedWidthMm", "installPlacement", "material"]) {
		assert.ok(!(key in unclearText.data.findings), key);
	}
	const unclearBlank = await analyze(a.id, asset(a), frame({ labelKind: visible("care") }, { imageQuality: "unclear" }));
	assert.deepEqual(unclearBlank.data.findings, {});
});

test("DELETE 实物案例图在已发布时拒绝移除，下架后清除当前图片和 sampleReference 并保留历史公开键", async () => {
	const d = await draft("删除实物图测试");
	const uploaded = await upload(d.id);
	assert.equal((await api(`${pathFor(d.id)}/physical-case-image`, undefined, "DELETE", {})).status, 401);
	const guard = { assetKey: asset(uploaded), templateUpdatedAt: uploaded.updatedAt };
	const withRef = await api(pathFor(d.id), {
		sampleDraftGuard: guard,
		sewingSpec: {
			...uploaded.sewingSpec,
			sampleReference: { assetKey: asset(uploaded), printedText: "测试印字" },
		},
	}, "PATCH");
	assert.equal(withRef.status, 200);
	assert.equal((await api(`${pathFor(d.id)}/publish`, {})).status, 200);
	const blocked = await api(`${pathFor(d.id)}/physical-case-image`, undefined, "DELETE");
	assert.equal(blocked.status, 400);
	assert.equal(blocked.data.error, "cannot_remove_published_sample_image");
	assert.equal((await api(`${pathFor(d.id)}/unpublish`, {})).status, 200);
	const cleared = await api(`${pathFor(d.id)}/physical-case-image`, undefined, "DELETE");
	assert.equal(cleared.status, 200);
	assert.equal(cleared.data.template.sewingSpec.diagramAssetKeys.physicalReference, undefined);
	assert.equal(cleared.data.template.sewingSpec.sampleReference, undefined);
	assert.ok(cleared.data.template.sewingSpec.publicSampleAssetKeys?.includes(asset(uploaded)));
	assert.equal((await api(publicFile(asset(uploaded)), undefined, "GET", {})).status, 200);
});

test("Batch 1 API: $0 价格阻断发布与已发布保存、占位标隐藏、项目隐私隔离、常规订单联系必填与材质种子完整", async () => {
	// 1. $0 price blocked on publish-check and PATCH of published template
	const zeroDraft = await draft("零价拦截测试");
	const uploadedZero = await upload(zeroDraft.id);
	assert.equal((await api(pathFor(uploadedZero.id), { referencePriceCents: 0 }, "PATCH")).status, 200);
	const checkZero = await api(`${pathFor(uploadedZero.id)}/publish-check`, {});
	assert.equal(checkZero.status, 200);
	assert.equal(checkZero.data.ok, false);
	assert.ok(checkZero.data.errors.some((e) => e.includes("参考单价必须大于 0")));
	const pubDraft = await draft("已发布零价拦截");
	const uploadedPub = await upload(pubDraft.id);
	assert.equal((await api(`${pathFor(uploadedPub.id)}/publish`, {})).status, 200);
	const badPatch = await api(pathFor(uploadedPub.id), { referencePriceCents: 0 }, "PATCH");
	assert.equal(badPatch.status, 400);
	assert.equal(badPatch.data.error, "published_template_invalid");

	// 2. isPlaceholder excluded from /api/catalog and /api/catalog/styles/:id
	const ph = await draft("占位隐藏测试");
	const uploadedPh = await upload(ph.id);
	assert.equal((await api(pathFor(uploadedPh.id), { isPlaceholder: true }, "PATCH")).status, 200);
	assert.equal((await api(`${pathFor(uploadedPh.id)}/publish`, {})).status, 200);
	const catalog = await api("/api/catalog", undefined, "GET", {});
	assert.equal(catalog.status, 200);
	assert.equal(catalog.data.styles.some((s) => s.id === uploadedPh.id), false);
	assert.equal((await api(`/api/catalog/styles/${uploadedPh.id}`, undefined, "GET", {})).status, 404);

	// 3. Project list privacy isolation & admin /api/admin/projects auth + contact persistence
	const created = await api("/api/projects/from-detail", {
		sourceStyleId: uploadedPub.id,
		projectContext: { brandName: "PRIVACY TEST" },
	}, "POST", {});
	assert.equal(created.status, 201);
	const pid = created.data.project.id;
	const submitted = await api(`/api/projects/${pid}/submit`, {
		confirmQuote: false,
		contactName: "张小姐",
		contactInfo: "wechat-zhang",
	}, "POST", {});
	assert.equal(submitted.status, 200);
	assert.equal(submitted.data.project.context.contactName, "张小姐");
	assert.equal(submitted.data.project.context.contactInfo, "wechat-zhang");
	const emptyList = await api("/api/projects", undefined, "GET", {});
	assert.equal(emptyList.status, 200);
	assert.deepEqual(emptyList.data.projects, []);
	const scopedList = await api(`/api/projects?ids=${encodeURIComponent(pid)}`, undefined, "GET", {});
	assert.equal(scopedList.status, 200);
	assert.equal(scopedList.data.projects.length, 1);
	assert.equal(scopedList.data.projects[0].contactName, "张小姐");
	assert.equal((await api("/api/admin/projects", undefined, "GET", {})).status, 401);
	const adminList = await api("/api/admin/projects?limit=50");
	assert.equal(adminList.status, 200);
	assert.ok(adminList.data.projects.some((p) => p.id === pid && p.contactInfo === "wechat-zhang"));

	// 4. Retail order requires contact & blank slug regenerates
	const missingContact = await api("/api/retail/orders", {
		goodsId: "rg-poly-bag",
		quantity: 100,
	}, "POST", {});
	assert.equal(missingContact.status, 400);
	assert.equal(missingContact.data.error, "contact_required");
	const validOrder = await api("/api/retail/orders", {
		goodsId: "rg-poly-bag",
		quantity: 100,
		contactName: "王先生",
		contactEmail: "13800000000",
	}, "POST", {});
	assert.equal(validOrder.status, 200);
	const slugPatched = await api("/api/admin/retail-goods/rg-poly-bag", {
		name: "通用OPP包装袋",
		slug: "",
	}, "PATCH");
	assert.equal(slugPatched.status, 200);
	assert.ok(slugPatched.data.good.slug.trim().length > 0);

	// 5. materialSeed rows exist alongside standard woven materials
	const mats = await api("/api/catalog/materials", undefined, "GET", {});
	assert.equal(mats.status, 200);
	const matIds = new Set(mats.data.materials.map((m) => m.id));
	assert.ok(matIds.has("mat-damask-woven"));
	assert.ok(matIds.has("mat-high-density"));
	assert.ok(matIds.has("mat-satin-care"));
});
