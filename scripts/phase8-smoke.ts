/**
 * Phase 8 API smoke (dev server + D1 local).
 * Run: npx tsx scripts/phase8-smoke.ts
 */
import assert from "node:assert/strict";

const BASE = process.env.SMOKE_BASE ?? "http://localhost:5173";

async function getJson<T>(path: string): Promise<T> {
	const res = await fetch(`${BASE}${path}`);
	const text = await res.text();
	assert.ok(res.ok, `${path} failed: ${res.status} ${text}`);
	return JSON.parse(text) as T;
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

const meta = await getJson<{ phase: number }>("/api/meta");
assert.equal(meta.phase, 8);

await postJson("/api/admin/seed-bootstrap");

const custom = await postJson<{
	project: { id: string; context: { entryOrigin?: string } };
	firstItem: { source: string; params: { expandedHeightMm: number } };
}>("/api/projects/from-custom", {
	materialType: "single_end_care_label",
	itemParams: { quantity: 800, foldMethod: "中折" },
});
assert.equal(custom.project.context.entryOrigin, "custom");
assert.equal(custom.firstItem.source, "custom");
assert.ok(custom.firstItem.params.expandedHeightMm > 60);

const quote = await getJson<{ quote: { status: string } }>(
	`/api/projects/${custom.project.id}/quote`,
);
assert.ok(quote.quote.status);

const copied = await postJson<{
	project: { id: string; context: { entryOrigin?: string } };
	items: { source: string }[];
}>(`/api/projects/${custom.project.id}/copy`, {
	paramsPatch: { quantity: 1200 },
	contentPatch: { composition: "100% COTTON" },
});
assert.notEqual(copied.project.id, custom.project.id);
assert.equal(copied.project.context.entryOrigin, "duplicated");
assert.equal(copied.items[0]?.source, "duplicated");

const original = await getJson<{ project: { id: string } }>(
	`/api/projects/${custom.project.id}`,
);
assert.equal(original.project.id, custom.project.id);

const upload = await postJson<{
	project: { id: string };
	firstItem: {
		content: { uploadSource?: { userConfirmedRecognition: boolean } };
	};
}>("/api/projects/from-upload", {
	materialType: "double_end_main_label",
	fileName: "old-main.pdf",
	mimeType: "application/pdf",
	kind: "legacy_label",
});
assert.equal(upload.firstItem.content.uploadSource?.userConfirmedRecognition, false);

const list = await getJson<{ projects: { id: string }[] }>("/api/projects?limit=5");
assert.ok(list.projects.length >= 2);

console.log("phase8-smoke: ok");