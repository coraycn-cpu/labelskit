/**
 * Factory renderer and project route smoke test (no preview, local services or remote bindings).
 * npx esbuild scripts/factory-artwork-smoke.ts --bundle --platform=node --format=esm --outfile=/tmp/labelskit-factory-smoke.mjs
 * node /tmp/labelskit-factory-smoke.mjs
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { deriveEditableRegionMm } from "../src/shared/canvas-editable-region";
import { CANVAS_PRESET_ICON_CATALOG } from "../src/shared/canvas-preset-icons";
import { buildCustomItemParams, buildCustomProjectContext } from "../src/shared/custom-defaults";
import type { DesignItemRecord } from "../src/shared/design";
import { buildFactoryArtwork, type ReadFactoryImage } from "../src/shared/factory-artwork";
import { FACTORY_ARTWORK_WARNINGS_HEADER } from "../src/shared/factory-artwork-contract";
import { DEFAULT_ITEM_CONTENT } from "../src/shared/item-content";
import { ALL_PRODUCT_TYPES, getCodeProductTypeSpec } from "../src/shared/product-types";
import { WOVEN_FOLD_IDS, WOVEN_FOLD_LABELS } from "../src/shared/woven-taxonomy";
import { factoryArtworkImageReader } from "../src/worker/routes/factory-artwork-images";
import { projectRoutes } from "../src/worker/routes/projects";

function fixture(materialType: DesignItemRecord["materialType"]): DesignItemRecord {
	return {
		id: "item",
		projectId: "project",
		templateId: null,
		source: "custom",
		materialType,
		name: "客户稿 & <生产>",
		params: buildCustomItemParams(materialType, {
			finishedWidthMm: 40.125,
			finishedHeightMm: 24.75,
			sewGuideOffsetMm: 2,
			foldBackMm: 5.5,
			sizePipMm: 4.5,
		}),
		content: { ...DEFAULT_ITEM_CONTENT },
		status: "draft",
		sortOrder: 0,
	};
}

const noImage: ReadFactoryImage = async () => ({ warning: "asset_unavailable" });
async function render(item: DesignItemRecord, reader = noImage) {
	const result = await buildFactoryArtwork(item, getCodeProductTypeSpec(item.materialType), reader);
	assert.ok(result);
	return result;
}

function svgMetadata(svg: string) {
	const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
	const raw = svg.match(/<metadata id="labelskit-production">([^<]+)<\/metadata>/u)?.[1];
	assert.ok(raw, "metadata must not contain raw markup");
	return JSON.parse(raw.replace(/&(amp|lt|gt|quot|apos);/gu, (_match, name: string) => entities[name]));
}

for (const type of ALL_PRODUCT_TYPES) {
	for (const fold of WOVEN_FOLD_IDS) {
		const item = fixture(type);
		item.params.foldMethod = WOVEN_FOLD_LABELS[fold];
		item.params.wovenTaxonomy = {
			labelKind: type.endsWith("care_label") ? "care" : type.endsWith("size_label") ? "size" : "main",
			wovenFoldMethod: fold,
			fixMethod: type.startsWith("double") ? "double_end_sew" : "top_sew",
			installPlacement: "side_seam",
		};
		// Preserve the saved production dimensions, not a fold-rule estimate.
		item.params.expandedWidthMm = fold === "straight_cut" ? 40.125 : 41.375;
		item.params.expandedHeightMm = fold === "straight_cut" ? 24.75 : 52.875;
		const region = deriveEditableRegionMm(type, item.params);
		const { svg, warnings } = await render(item);
		const data = svgMetadata(svg);
		assert.match(svg, /width="40\.125mm" height="24\.75mm" viewBox="0 0 40\.125 24\.75"/u);
		assert.ok(svg.includes(`transform="translate(${region.left} ${region.top})" clip-path="url(#editable-clip)"`));
		assert.match(svg, /id="artwork" clip-path="url\(#finished-clip\)"/u);
		assert.deepEqual(data.editableRegionMm, region);
		assert.deepEqual(data.expandedMm, { width: item.params.expandedWidthMm, height: item.params.expandedHeightMm });
		assert.equal(data.layout, "finished_front");
		assert.equal(data.material, item.params.material);
		assert.equal(data.process, item.params.process);
		assert.equal(data.foldMethod, item.params.foldMethod);
		assert.equal(data.foldBackMm, 5.5);
		assert.equal(data.sewEdge, item.params.sewEdge);
		assert.equal(data.sewGuideOffsetMm, 2);
		assert.equal(data.seamAllowanceMm, item.params.seamAllowanceMm);
		assert.deepEqual(data.wovenTaxonomy, item.params.wovenTaxonomy);
		assert.equal(warnings.some((w) => w.code === "unfolded_layout_unavailable"), fold !== "straight_cut");
		assert.ok(warnings.some((w) => w.code === "live_text"));
		if (type.endsWith("care_label")) assert.match(svg, /data-element="careSymbols"[^>]+><svg/u);
		if (type.endsWith("size_label")) assert.match(svg, /data-element="sizeLabel"/u);
		if (type.endsWith("main_label")) assert.match(svg, /data-element="logoText"/u);
	}
}

const care = fixture("single_end_care_label");
care.params.editableRegionMm = { left: 3.375, top: 4.625, width: 35, height: 18 };
care.content = {
	...care.content,
	composition: "",
	sizeLabel: "不用导出",
	careSymbols: [],
	careTextZh: "第一行\n第二行",
	companyPresetContent: {
		composition: '<油 & "水"> \u0001 👕',
		careSymbols: ["dryclean_P", "unknown<care>"],
		textStyles: { composition: { fontFamily: "times", fontSizeMm: 1.65, bold: true } },
	},
	dismissedCanvasElementKeys: ["sizeLabel"],
	textSlotIds: ['special"&<>'],
	textSlotText: { 'special"&<>': "x < y & 'z'" },
	canvasElements: {
		composition: { xMm: -0.5, yMm: 1, widthMm: 34, heightMm: 4, zIndex: 6 },
		careTextZh: { xMm: 0, yMm: 5, widthMm: 34, heightMm: 4, zIndex: 2 },
		'text:special"&<>': { xMm: 1, yMm: 9.5, widthMm: 33, heightMm: 2, zIndex: 12 },
	},
	textStyles: { composition: { color: "url(https://example.test/never-fetch)" } },
};
const custom = await render(care);
assert.match(custom.svg, /x="-0\.5" y="1" width="34" height="4"/u);
assert.match(custom.svg, /font-size="1\.65" font-weight="700"/u);
assert.match(custom.svg, /&lt;油 &amp; &quot;水&quot;&gt; � 👕/u);
assert.match(custom.svg, /text:special&quot;&amp;&lt;&gt;/u);
assert.match(custom.svg, /第一行<\/tspan><tspan[^>]+>第二行/u);
assert.doesNotMatch(custom.svg, /不用导出|https:\/\/example\.test|<script|&lt;script/u);
assert.ok(custom.svg.indexOf('data-element="careTextZh"') < custom.svg.indexOf('data-element="composition"'));
assert.ok(["artwork_clipped", "company_preset_content", "invalid_layer", "unsupported_symbol"]
	.every((code) => custom.warnings.some((warning) => warning.code === code)));

// Check every shipped icon, including wash digits and dry-clean letters, needs no system font.
for (const icons of [CANVAS_PRESET_ICON_CATALOG.slice(0, 20), CANVAS_PRESET_ICON_CATALOG.slice(20)]) {
	const item = fixture("single_end_care_label");
	item.content.dismissedCanvasElementKeys = ["sizeLabel", "composition", "careSymbols", "careTextZh"];
	item.content.presetIconSlotIds = icons.map(({ id }) => id);
	item.content.presetIconBySlot = Object.fromEntries(icons.map(({ id }) => [id, id]));
	item.content.canvasElements = Object.fromEntries(icons.map(({ id }, index) => [
		`presetIcon:${id}`, { xMm: index % 8 * 4, yMm: Math.floor(index / 8) * 4, widthMm: 3, heightMm: 3, zIndex: index },
	]));
	const { svg, warnings } = await render(item);
	for (const { id } of icons) assert.ok(svg.includes(`data-element="presetIcon:${id}"`), id);
	assert.match(svg, /<path /u);
	assert.doesNotMatch(svg, /<text|<image/u);
	assert.ok(!warnings.some(({ code }) => code === "unsupported_symbol" || code === "live_text"));
}

const main = fixture("double_end_main_label");
const own = "projects/project/items/item/params/logoGraphic/logo.png";
const external = "https://example.test/icon.png";
const unsafe = "projects/project/items/item/params/extraIcon_unsafe/unsafe.svg";
const large = "projects/project/items/item/params/extraIcon_large/large.png";
const missing = "projects/project/items/item/params/extraIcon_missing/missing.png";
const png = Uint8Array.from(Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=",
	"base64",
));
const refs = new Map([
	[own, { mimeType: "image/png", size: png.length }],
	[unsafe, { mimeType: "image/svg+xml", size: 100 }],
	[large, { mimeType: "image/png", size: 3 * 1024 * 1024 }],
]);
const heads: string[] = [];
const gets: string[] = [];
const files = {
	head: async (key: string) => {
		heads.push(key);
		const stat = refs.get(key);
		return stat ? { etag: "test-etag", size: stat.size, httpMetadata: { contentType: stat.mimeType } } : null;
	},
	get: async (key: string, options: { onlyIf: { etagMatches: string } }) => {
		assert.equal(options.onlyIf.etagMatches, "test-etag");
		gets.push(key);
		return { body: new ReadableStream(), size: png.length, arrayBuffer: async () => png.slice().buffer };
	},
} as unknown as R2Bucket;
main.content.extraIconSlotIds = ["external", "unsafe", "large", "missing", "empty"];
main.content.paramImages = [
	["logoGraphic", own], ["extraIcon_external", external], ["extraIcon_unsafe", unsafe],
	["extraIcon_large", large], ["extraIcon_missing", missing],
].map(([paramKey, assetKey]) => ({ paramKey, assetKey, fileName: "picture", mimeType: "image/png", uploadedAt: "" }));
main.content.canvasElements = Object.fromEntries(main.content.extraIconSlotIds.map((id) => [
	`extraIcon:${id}`, { xMm: 1, yMm: 1, widthMm: 4, heightMm: 4, zIndex: 10 },
]));
const raster = await render(main, factoryArtworkImageReader(files, main));
assert.match(raster.svg, /<image [^>]+preserveAspectRatio="xMidYMid meet" xlink:href="data:image\/png;base64,iVBOR/u);
assert.doesNotMatch(raster.svg, /<image[^>]+\/api\/|example\.test|unsafe\.svg|上传图片/u);
assert.deepEqual(gets, [own]);
assert.deepEqual(heads, [own, unsafe, large, missing]);
assert.ok(["raster_image", "asset_blocked", "asset_unsupported", "asset_too_large", "asset_unavailable"]
	.every((code) => raster.warnings.some((warning) => warning.code === code)));

const copied = { ...main, id: "copy", projectId: "copy-project" };
const blocked = await factoryArtworkImageReader(files, copied)({ source: "upload", paramKey: "logoGraphic", assetKey: own });
assert.deepEqual(blocked, { warning: "asset_blocked" });
assert.deepEqual(
	await factoryArtworkImageReader(undefined, main)({ source: "upload", paramKey: "logoGraphic", assetKey: own }),
	{ warning: "asset_unavailable" },
);
const signatureMismatch = await render(main, async () => ({
	mimeType: "image/png", bytes: new TextEncoder().encode("<svg/>"),
}));
assert.doesNotMatch(signatureMismatch.svg, /<image/u);
assert.ok(signatureMismatch.warnings.some(({ code }) => code === "asset_unsupported"));

const noPrintableLayers = fixture("single_end_size_label");
noPrintableLayers.params.expandedHeightMm = 0;
noPrintableLayers.content.canvasElements = {
	sizeLabel: { xMm: 999, yMm: 999, widthMm: 3, heightMm: 3, zIndex: 1 },
};
const empty = await render(noPrintableLayers);
assert.doesNotMatch(empty.svg, /data-element="sizeLabel"/u);
assert.ok(["artwork_clipped", "empty_artwork", "expanded_dimensions_unavailable"]
	.every((code) => empty.warnings.some((warning) => warning.code === code)));

// Request the real Hono routes directly with real SQLite queries and a minimal D1 adapter.
const db = new DatabaseSync(":memory:");
const migrations = "src/worker/db/migrations";
for (const file of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) {
	db.exec(readFileSync(`${migrations}/${file}`, "utf8"));
}
const DB = {
	prepare(sql: string) {
		function bind(...values: SQLInputValue[]) {
			return {
				all: async () => ({ results: db.prepare(sql).all(...values) }),
				raw: async () => Object.values(db.prepare(sql).all(...values)).map(Object.values),
				run: async () => {
					db.prepare(sql).run(...values);
					return { results: [], success: true };
				},
			};
		}
		return { ...bind(), bind };
	},
} as unknown as D1Database;
db.prepare("insert into projects(id, name, status, context_json) values (?, ?, ?, ?)")
	.run("project", "测试", "draft", JSON.stringify(buildCustomProjectContext()));
db.prepare(`insert into design_items
	(id, project_id, source, material_type, name, params_json, content_json)
	values (?, ?, ?, ?, ?, ?, ?)`)
	.run("item", "project", main.source, main.materialType, main.name, JSON.stringify(main.params),
		JSON.stringify({ ...main.content, logoText: "", companyPresetContent: { logoText: '共用预设 & <test>' } }));

const bindings = { DB, FILES: files } as Env;
const path = "/project/items/item/artwork.svg";
const response = await projectRoutes.request(path, undefined, bindings);
assert.equal(response.status, 200);
assert.equal(response.headers.get("Content-Type"), "image/svg+xml; charset=utf-8");
assert.equal(response.headers.get("Content-Disposition"), 'attachment; filename="labelskit-project-item-artwork.svg"');
assert.equal(response.headers.get("Cache-Control"), "private, no-store");
assert.match(response.headers.get(FACTORY_ARTWORK_WARNINGS_HEADER) ?? "", /raster_image/u);
const routeSvg = await response.text();
assert.match(routeSvg, /共用预设 &amp; &lt;test&gt;/u);
assert.match(routeSvg, /<image /u);
assert.equal((await projectRoutes.request("/missing/items/item/artwork.svg", undefined, bindings)).status, 404);
assert.equal((await projectRoutes.request("/project/items/missing/artwork.svg", undefined, bindings)).status, 404);

const exported = await projectRoutes.request("/project/export", undefined, bindings);
assert.equal(exported.status, 200);
assert.equal((await exported.json()).version, 1);
const workOrders = await projectRoutes.request("/project/work-orders", undefined, bindings);
assert.equal(workOrders.status, 200);
assert.equal((await workOrders.json()).materials.length, 1);
const confirmProject = () => projectRoutes.request("/project/submit", {
	method: "POST",
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify({ confirmQuote: true }),
}, bindings);
const submit = await confirmProject();
assert.equal(submit.status, 422);
assert.equal(db.prepare("select status from projects where id = ?").get("project")?.status, "draft");

db.prepare("update design_items set params_json = ?, content_json = ? where id = ?").run(
	JSON.stringify({
		...main.params,
		paramConfirmations: { material: true, dimensions: true, process: true, sewPlacement: true },
	}),
	JSON.stringify(main.content),
	"item",
);
const confirmed = await confirmProject();
assert.equal(confirmed.status, 200);
assert.equal((await confirmed.json()).exportHint, "/api/projects/project/export");
assert.equal(db.prepare("select status from projects where id = ?").get("project")?.status, "pending_confirm");
assert.equal((await projectRoutes.request(path, undefined, bindings)).status, 200);

db.prepare("update design_items set params_json = ? where id = ?")
	.run(JSON.stringify({ ...main.params, finishedWidthMm: 0 }), "item");
assert.equal((await projectRoutes.request(path, undefined, bindings)).status, 422);
db.close();
if (process.argv.includes("--svg")) process.stdout.write(routeSvg);
else console.log("factory-artwork-smoke ok");
