import { describe, expect, test } from "bun:test";
import { ItemSaveQueue } from "../src/react-app/lib/item-save-queue";
import { fitWorkbenchItems, placeWorkbenchItems } from "../src/react-app/lib/workbench-layout";
import { buildCustomItemParams } from "../src/shared/custom-defaults";
import type { DesignItemRecord } from "../src/shared/design";
import { templateItemContent } from "../src/shared/item-content";
import { mergeAddedProjectItem } from "../src/shared/merge-project-bundle";
import type { ProjectBundleResponse } from "../src/shared/design";

function deferred() {
	let resolve!: () => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
	return { promise, resolve, reject };
}

async function drain() {
	for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

describe("workbench save queue", () => {
	test("different labels can finish out of order; the latest same-label edit waits", async () => {
		const a = deferred();
		const b = deferred();
		const snapshots: string[] = [];
		const queue = new ItemSaveQueue(async (snapshot: string) => {
			snapshots.push(snapshot);
			if (snapshot === "a1") await a.promise;
			if (snapshot === "b1") await b.promise;
		}, () => undefined, 60_000);
		queue.enqueue("main:content", "a1");
		queue.flushPending();
		queue.enqueue("main:content", "a2");
		queue.enqueue("size:content", "b1");
		queue.flushPending();
		await drain();
		expect(snapshots).toEqual(["a1", "b1"]);
		b.resolve();
		await drain();
		expect(queue.status("size:content")).toBe("saved");
		expect(queue.values()).toEqual(["a2"]);
		a.resolve();
		await drain();
		expect(snapshots).toEqual(["a1", "b1", "a2"]);
		expect(queue.status()).toBe("saved");
	});

	test("retains a failed draft and keeps upload out of the autosave race", async () => {
		const a = deferred();
		const asset = deferred();
		const snapshots: string[] = [];
		const queue = new ItemSaveQueue(async (snapshot: string) => {
			snapshots.push(snapshot);
			if (snapshot === "a1" && snapshots.length === 1) await a.promise;
		}, () => undefined, 60_000);
		queue.enqueue("main:content", "a1");
		queue.flushPending();
		const request = queue.runExclusive("main:content", async () => {
			snapshots.push("asset");
			await asset.promise;
		});
		a.reject(new Error("network"));
		await drain();
		expect(snapshots).toEqual(["a1", "asset"]);
		asset.resolve();
		await request;
		expect(queue.status()).toBe("failed");
		expect(queue.values()).toEqual(["a1"]);
		queue.retry();
		await drain();
		expect(snapshots).toEqual(["a1", "asset", "a1"]);
		expect(queue.status()).toBe("saved");
	});
});

function item(id: string, type: DesignItemRecord["materialType"]): DesignItemRecord {
	return {
		id, projectId: "project", templateId: null, source: "template",
		materialType: type, name: id, params: buildCustomItemParams(type),
		content: templateItemContent(type, "", []), status: "draft", sortOrder: 0,
	};
}

test("merges only the added label and retains an unsaved draft and work order status", () => {
	const main = item("main", "double_end_main_label");
	main.content.logoText = "本地尚未保存的稿件";
	const local: ProjectBundleResponse = {
		project: {
			id: "project", name: "test", status: "draft", createdAt: "",
			context: { brandName: "", styleCode: "", garmentTypes: [], targetLanguages: [], salesMarket: "",
				sourceStyleId: "", sourceStyleName: "", sourceStyleSlug: "" },
		},
		items: [main],
	};
	const size = item("size", "single_end_size_label");
	const after = mergeAddedProjectItem(local, size);
	expect(after.items.map((row) => row.id)).toEqual(["main", "size"]);
	expect(after.items[0].content.logoText).toBe("本地尚未保存的稿件");
	expect(after.project).toBe(local.project);
	expect(mergeAddedProjectItem(after, size)).toBe(after);
});

test("packs new labels without moving a manually arranged label and fits actual bounds", () => {
	const items = [
		item("care", "single_end_care_label"), item("main", "double_end_main_label"),
		item("size", "single_end_size_label"),
	];
	const main = { xMm: 12, yMm: 14 };
	const positions = placeWorkbenchItems(items, { main });
	expect(positions.main).toEqual(main);
	expect(positions.size.xMm).toBeGreaterThan(main.xMm + items[1].params.finishedWidthMm);
	expect(positions.care.xMm).toBeGreaterThan(positions.size.xMm + items[2].params.finishedWidthMm);
	const view = { width: 300, height: 420 };
	const fit = fitWorkbenchItems(items, positions, view, true);
	expect(fit).not.toBeNull();
	expect(fit!.panX).toBe(0);
	expect(fit!.panY).toBe(0);
	for (const i of items) {
		expect(positions[i.id].xMm * 5 * fit!.zoom + fit!.panX).toBeGreaterThan(0);
		expect((positions[i.id].xMm + i.params.finishedWidthMm) * 5 * fit!.zoom + fit!.panX).toBeLessThan(view.width);
	}
});

test("single small label auto-fits above 155% anchored at origin while lockOrigin=false focuses offset item", () => {
	const main = item("main", "single_end_main_label");
	main.params.finishedWidthMm = 50;
	main.params.finishedHeightMm = 15;
	const positions = { main: { xMm: 12, yMm: 14 } };
	const desktop = { width: 900, height: 600 };
	const fitSingle = fitWorkbenchItems([main], positions, desktop, true);
	expect(fitSingle).not.toBeNull();
	expect(fitSingle!.panX).toBe(0);
	expect(fitSingle!.panY).toBe(0);
	expect(fitSingle!.zoom).toBeGreaterThan(1.55);
	expect(fitSingle!.zoom).toBeLessThanOrEqual(3);

	const offsetItem = item("care", "single_end_care_label");
	const offsetPos = { care: { xMm: 140, yMm: 20 } };
	const focused = fitWorkbenchItems([offsetItem], offsetPos, desktop, true, { lockOrigin: false });
	expect(focused).not.toBeNull();
	const leftPx = offsetPos.care.xMm * 5 * focused!.zoom + focused!.panX;
	const rightPx = (offsetPos.care.xMm + offsetItem.params.finishedWidthMm) * 5 * focused!.zoom + focused!.panX;
	expect(leftPx).toBeGreaterThan(0);
	expect(rightPx).toBeLessThan(desktop.width);
});

test("mergeItemContent and applyItemContentSnapshot manage textSlotStyles cleanly", async () => {
	const { applyItemContentSnapshot, mergeItemContent } = await import("../src/shared/item-content");
	const base = templateItemContent("single_end_main_label", "STYLE", []);
	const withSlot = mergeItemContent(base, {
		textSlotIds: ["s1", "s2"],
		textSlotText: { s1: "EST. 2026", s2: "SHANGHAI" },
		textSlotStyles: { s1: { fontFamily: "system-serif", color: "#a24f3f" } },
	});
	const merged = mergeItemContent(withSlot, {
		textSlotStyles: { s1: { bold: true }, s2: { color: "#252422" } },
	});
	expect(merged.textSlotStyles).toEqual({
		s1: { fontFamily: "system-serif", color: "#a24f3f", bold: true },
		s2: { color: "#252422" },
	});
	const afterDelete = mergeItemContent(merged, {
		removeCanvasElementKeys: ["text:s1"],
	});
	expect(afterDelete.textSlotStyles).toEqual({ s2: { color: "#252422" } });
	const cleared = applyItemContentSnapshot(afterDelete, { logoText: "STYLE" });
	expect(cleared.textSlotStyles).toBeUndefined();
});

test("materialImageUrl and resolveMaterialTextureUrl resolve static, R2, id, name, and keyword fallbacks", async () => {
	const { materialImageUrl, resolveMaterialTextureUrl } = await import("../src/shared/materials");
	expect(materialImageUrl("/materials/damask-woven.jpg")).toBe("/materials/damask-woven.jpg");
	expect(materialImageUrl("materials/mat-1/foo.png")).toBe("/api/files/materials/mat-1/foo.png");
	expect(materialImageUrl(null)).toBeUndefined();
	expect(materialImageUrl("   ")).toBeUndefined();

	const materials = [
		{
			id: "mat-damask-woven",
			slug: "damask-woven",
			name: "Damask缎纹织唛",
			imageAssetKey: "/materials/damask-woven.jpg",
			colors: [],
			composition: "100% Polyester Damask",
			description: "",
			compatibleProductTypes: [],
			status: "published" as const,
			createdAt: "2026-01-01T00:00:00.000Z",
			updatedAt: "2026-01-01T00:00:00.000Z",
		},
		{
			id: "mat-satin-label",
			slug: "satin-label",
			name: "缎面标签",
			imageAssetKey: "/materials/satin-ribbon.jpg",
			colors: [],
			composition: "100% Polyester Satin",
			description: "",
			compatibleProductTypes: [],
			status: "published" as const,
			createdAt: "2026-01-01T00:00:00.000Z",
			updatedAt: "2026-01-01T00:00:00.000Z",
		},
		{
			id: "mat-cotton-label",
			slug: "cotton-label",
			name: "棉质标签",
			imageAssetKey: "/materials/cotton-weave.jpg",
			colors: [],
			composition: "100% Cotton",
			description: "",
			compatibleProductTypes: [],
			status: "published" as const,
			createdAt: "2026-01-01T00:00:00.000Z",
			updatedAt: "2026-01-01T00:00:00.000Z",
		},
		{
			id: "mat-recycled-poly",
			slug: "recycled-polyester-label",
			name: "再生聚酯标签",
			imageAssetKey: "/materials/recycled-poly.jpg",
			colors: [],
			composition: "Recycled Polyester",
			description: "",
			compatibleProductTypes: [],
			status: "published" as const,
			createdAt: "2026-01-01T00:00:00.000Z",
			updatedAt: "2026-01-01T00:00:00.000Z",
		},
	];

	expect(resolveMaterialTextureUrl(materials, { materialId: "mat-cotton-label" })).toBe("/materials/cotton-weave.jpg");
	expect(resolveMaterialTextureUrl(materials, { materialName: "缎面标签" })).toBe("/materials/satin-ribbon.jpg");
	expect(resolveMaterialTextureUrl(materials, { materialName: "高密织唛" })).toBe("/materials/damask-woven.jpg");
	expect(resolveMaterialTextureUrl(materials, { materialName: "涤棉缎面带" })).toBe("/materials/satin-ribbon.jpg");
	expect(resolveMaterialTextureUrl(materials, { materialName: "纯棉洗标" })).toBe("/materials/cotton-weave.jpg");
	expect(resolveMaterialTextureUrl(materials, { materialName: "再生聚酯" })).toBe("/materials/recycled-poly.jpg");
});

test("mergeItemContent deep-merges canvasVisual and buildFactoryArtwork emits borderFrame", async () => {
	const { mergeItemContent } = await import("../src/shared/item-content");
	const { buildFactoryArtwork } = await import("../src/shared/factory-artwork");
	const { buildCustomItemParams } = await import("../src/shared/custom-defaults");
	const { getCodeProductTypeSpec } = await import("../src/shared/product-types");

	const base = templateItemContent("double_end_main_label", "FRAME", []);
	const withBg = mergeItemContent(base, {
		canvasVisual: { baseColor: "#a24f3f" },
	});
	const withBorder = mergeItemContent(withBg, {
		canvasVisual: { borderFrame: true, borderFrameColor: "#a24f3f" },
	});
	expect(withBorder.canvasVisual).toEqual({
		baseColor: "#a24f3f",
		borderFrame: true,
		borderFrameColor: "#a24f3f",
	});
	const withBorderCleared = mergeItemContent(withBorder, {
		canvasVisual: { borderFrameColor: "" },
	});
	expect(withBorderCleared.canvasVisual).toEqual({
		baseColor: "#a24f3f",
		borderFrame: true,
	});
	const withBorderOff = mergeItemContent(withBorderCleared, {
		canvasVisual: { borderFrame: false },
	});
	expect(withBorderOff.canvasVisual).toEqual({
		baseColor: "#a24f3f",
		borderFrame: false,
	});

	const params = buildCustomItemParams("double_end_main_label", {
		finishedWidthMm: 50,
		finishedHeightMm: 20,
		foldBackMm: 5,
		seamAllowanceMm: 3,
	});
	const spec = getCodeProductTypeSpec("double_end_main_label");
	const readImage = async () => ({ warning: "asset_missing" as const });
	const onArt = await buildFactoryArtwork(
		{
			id: "item-1",
			projectId: "proj-1",
			templateId: null,
			source: "custom",
			materialType: "double_end_main_label",
			name: "主唛",
			params,
			content: withBorder,
			status: "draft",
			sortOrder: 0,
		},
		spec,
		readImage,
	);
	expect(onArt?.svg).toContain('data-element="borderFrame"');
	expect(onArt?.svg).toContain('stroke="#a24f3f"');

	const offArt = await buildFactoryArtwork(
		{
			id: "item-1",
			projectId: "proj-1",
			templateId: null,
			source: "custom",
			materialType: "double_end_main_label",
			name: "主唛",
			params,
			content: withBorderOff,
			status: "draft",
			sortOrder: 0,
		},
		spec,
		readImage,
	);
	expect(offArt?.svg).not.toContain('data-element="borderFrame"');
});
