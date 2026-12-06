/**
 * Phase 7 API smoke against local Vite worker (dev server must be running).
 * Run: npx tsx scripts/phase7-smoke.ts
 */
import assert from "node:assert/strict";

const BASE = process.env.SMOKE_BASE ?? "http://localhost:5173";

async function getJson<T>(path: string): Promise<T> {
	const res = await fetch(`${BASE}${path}`);
	assert.ok(res.ok, `${path} failed: ${res.status}`);
	return res.json() as Promise<T>;
}

async function postJson<T>(path: string, body?: unknown): Promise<T> {
	const res = await fetch(`${BASE}${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: body ? JSON.stringify(body) : "{}",
	});
	const text = await res.text();
	assert.ok(res.ok, `${path} failed: ${res.status} ${text}`);
	return JSON.parse(text) as T;
}

const meta = await getJson<{ phase: number; catalog: { source: string } }>(
	"/api/meta",
);
assert.equal(meta.phase, 7);
assert.equal(meta.catalog.source, "d1");

await postJson("/api/admin/seed-bootstrap");

const catalog = await getJson<{
	styles: { id: string; status: string }[];
	suites: unknown[];
}>("/api/catalog");
assert.ok(catalog.styles.length >= 8, "expected seeded published styles");
assert.ok(catalog.suites.length >= 1, "expected seeded suites");

const detail = await getJson<{
	detail: {
		parameterSchema?: { fields: unknown[] };
		parameterPresets?: { name: string }[];
		extras: { recommendedMaterials: unknown[] };
	};
}>("/api/catalog/styles/tpl-care-bilingual-minimal/detail");

assert.ok(detail.detail.parameterSchema?.fields.length, "schema on detail");
assert.ok(
	detail.detail.parameterPresets?.length,
	"presets on detail",
);
assert.ok(
	detail.detail.extras.recommendedMaterials.length >= 1,
	"related materials",
);

const admin = await getJson<{
	templates: { id: string }[];
}>("/api/admin/templates");
assert.ok(admin.templates.length >= 8);

console.log("phase7-smoke: ok");