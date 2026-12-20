/**
 * Admin schematic screenshots + layout assertions.
 * npm run build && node scripts/capture-schematic-screenshots.mjs <main.png> <care.png>
 */
import { readFile, readdir, mkdir, unlink } from "node:fs/promises";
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
const [mainOut, careOut] = process.argv.slice(2);
if (!mainOut || !careOut) {
	console.error("usage: node scripts/capture-schematic-screenshots.mjs <main.png> <care.png>");
	process.exit(1);
}

/** 验收用典型可印主唛（自动化测试保留 12×50 不足场景）。 */
const MAIN_SCREENSHOT_SPEC = {
	finishedWidthMm: 20,
	finishedHeightMm: 50,
	foldBackMm: 5,
	seamAllowanceMm: 6,
	wovenFoldMethod: "end_fold",
	fixMethod: "double_end_sew",
	labelKind: "main",
};

const artifact = await readFile(new URL("dist/labelskit/index.js", root), "utf8");
const worker = new Miniflare({
	workers: [{
		config: {
			name: "schematic-regression",
			compatibilityDate: "2026-08-18",
			manifest: { mainModule: "index.js", modules: { "index.js": { type: "esm", contents: artifact } } },
			env: {
				DB: { type: "d1", id: "schematic-regression" },
				FILES: { type: "r2", name: "schematic-regression" },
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
if (!mainTpl || !careTpl) {
	throw new Error("seed templates missing main or care");
}

const patchRes = await worker.dispatchFetch(`${origin}/api/admin/templates/${mainTpl.id}`, {
	method: "PATCH",
	headers: { ...adminHeaders, "Content-Type": "application/json" },
	body: JSON.stringify({
		sewingSpec: { ...mainTpl.sewingSpec, ...MAIN_SCREENSHOT_SPEC },
	}),
});
if (!patchRes.ok) {
	throw new Error(`failed to patch main template: ${patchRes.status} ${await patchRes.text()}`);
}

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 1400 } });
await page.route("**/*", async (route) => {
	const request = route.request();
	const url = new URL(request.url());
	if (url.origin !== origin) return route.abort();
	if (url.pathname.startsWith("/api/")) {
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
	const file = url.pathname.startsWith("/assets/") ? url.pathname.slice(1) : "index.html";
	return route.fulfill({ path: new URL(file, client).pathname });
});

await page.goto(`${origin}/admin`);
await page.getByLabel("管理口令").fill(adminToken);
await page.getByRole("button", { name: "进入后台" }).click();

async function labelBodyBox(box) {
	return box.evaluate((el) => {
		const rect = el.querySelector("svg > rect");
		if (!rect) return null;
		const r = rect.getBoundingClientRect();
		return { x: r.x, y: r.y, width: r.width, height: r.height };
	});
}

/** 折线端点与文案 bbox 在像素上是否相交（竖向折线 x 恒定）。 */
function verticalLineHitsText(line, textBox, pad = 1.5) {
	const x = line.x1;
	const y0 = Math.min(line.y1, line.y2);
	const y1 = Math.max(line.y1, line.y2);
	const tx = textBox.x + textBox.width / 2;
	const ty0 = textBox.y;
	const ty1 = textBox.y + textBox.height;
	if (tx + pad < x - pad || tx - pad > x + pad) return false;
	return y1 > ty0 + pad && y0 < ty1 - pad;
}

async function capture(tpl, outPath, expectations) {
	await page.locator("aside button").filter({ hasText: tpl.name.slice(0, 6) }).first().click();
	const box = page.locator(`[data-blank-preview][data-material-type="${tpl.materialType}"]`);
	await box.waitFor({ state: "visible" });
	const printable = await box.getAttribute("data-printable");
	if (printable !== expectations.printable) {
		throw new Error(`${tpl.materialType} printable=${printable} expected ${expectations.printable}`);
	}
	const widthMm = Number(await box.getAttribute("data-width"));
	const heightMm = Number(await box.getAttribute("data-height"));
	if (!Number.isFinite(widthMm) || !Number.isFinite(heightMm)) {
		throw new Error("missing data-width/data-height on preview");
	}

	const bodyBox = await labelBodyBox(box);
	if (!bodyBox || bodyBox.width < 8 || bodyBox.height < 8) {
		throw new Error("label body rect missing");
	}

	if (expectations.printable === "true" && expectations.kind === "main") {
		const primary = box.locator("[data-schematic-primary]");
		await primary.waitFor();
		const pb = await primary.boundingBox();
		if (!pb || pb.width < pb.height * 0.9) {
			throw new Error(`main brand not horizontal enough: ${pb?.width}x${pb?.height}`);
		}
		const margin = 2;
		if (
			pb.x < bodyBox.x - margin ||
			pb.x + pb.width > bodyBox.x + bodyBox.width + margin ||
			pb.y < bodyBox.y - margin ||
			pb.y + pb.height > bodyBox.y + bodyBox.height + margin
		) {
			throw new Error("main primary text outside label body");
		}
		const face = box.locator('[data-face-preview="main"] text');
		const faceCount = await face.count();
		const foldSegments = await box.evaluate((el) => {
			const lines = [...el.querySelectorAll("svg line")].filter((n) => {
				const dash = n.getAttribute("stroke-dasharray");
				return dash && Number(n.getAttribute("x1")) === Number(n.getAttribute("x2"));
			});
			return lines.map((l) => ({
				x1: Number(l.getAttribute("x1")),
				y1: Number(l.getAttribute("y1")),
				x2: Number(l.getAttribute("x2")),
				y2: Number(l.getAttribute("y2")),
			}));
		});
		for (let i = 0; i < faceCount; i++) {
			const tb = await face.nth(i).boundingBox();
			if (!tb) continue;
			for (const seg of foldSegments) {
				if (verticalLineHitsText(seg, tb)) {
					throw new Error("fold line overlaps main face text");
				}
			}
		}
	}

	if (expectations.printable === "true" && expectations.kind === "care") {
		const face = box.locator('[data-face-preview="care"]');
		await face.waitFor();
		const textBounds = await box.evaluate((el) => {
			const inner = el.querySelector("clipPath rect");
			if (!inner) return { ok: false, reason: "missing clip" };
			const clip = {
				x: Number(inner.getAttribute("x")),
				y: Number(inner.getAttribute("y")),
				w: Number(inner.getAttribute("width")),
				h: Number(inner.getAttribute("height")),
			};
			const svg = el.querySelector("svg");
			const texts = [...el.querySelectorAll('[data-face-preview="care"] text')];
			const lines = texts.map((t, i) => {
				const b = t.getBBox();
				return {
					i,
					w: b.width,
					h: b.height,
					x: b.x,
					y: b.y,
					text: (t.textContent ?? "").slice(0, 24),
				};
			});
			const margin = 1.5;
			for (const line of lines) {
				if (line.w < line.h * 0.4) {
					return { ok: false, reason: `care line ${line.i} not horizontal` };
				}
				if (
					line.x < clip.x - margin ||
					line.x + line.w > clip.x + clip.w + margin ||
					line.y < clip.y - margin ||
					line.y + line.h > clip.y + clip.h + margin
				) {
					return {
						ok: false,
						reason: `care line ${line.i} outside clip (${line.text})`,
						clip,
						line,
					};
				}
			}
			const icons = el.querySelector('[data-face-preview="care"] foreignObject');
			if (!icons) return { ok: false, reason: "missing care icons" };
			const ib = icons.getBBox();
			if (ib.height < 2) return { ok: false, reason: "care icons collapsed" };
			if (
				ib.x < clip.x - margin ||
				ib.x + ib.width > clip.x + clip.w + margin
			) {
				return { ok: false, reason: "care icons outside clip horizontal" };
			}
			return { ok: true, lineCount: lines.length, svgH: svg?.viewBox?.baseVal?.height };
		});
		if (!textBounds.ok) {
			throw new Error(textBounds.reason ?? "care layout check failed");
		}
		const iconGlyphs = face.locator("foreignObject svg, foreignObject span");
		if ((await iconGlyphs.count()) < 1) {
			throw new Error("no care symbols rendered");
		}
	}

	if (expectations.printable === "false") {
		await box.locator("[data-schematic-no-printable]").waitFor();
	}

	await mkdir(dirname(outPath), { recursive: true });
	try {
		await unlink(outPath);
	} catch {
		/* fresh overwrite */
	}
	await box.screenshot({ path: outPath });
	console.log(
		`wrote ${resolve(outPath)} printable=${printable} size=${widthMm}×${heightMm}mm`,
	);
	return { bodyBox, widthMm, heightMm };
}

const mainMetrics = await capture(mainTpl, mainOut, {
	printable: "true",
	kind: "main",
});
const careMetrics = await capture(careTpl, careOut, {
	printable: "true",
	kind: "care",
});

if (careMetrics.bodyBox.height < mainMetrics.bodyBox.height - 2) {
	throw new Error(
		`care body shorter than main in screenshot (care ${careMetrics.bodyBox.height}px vs main ${mainMetrics.bodyBox.height}px)`,
	);
}

await browser.close();
await worker.dispose();