import { describe, expect, test } from "bun:test";
import {
	computeSewGuideGeometryMm,
	resolveFixMethodForItem,
} from "../src/shared/sew-guide-geometry";
import { FIX_METHOD_IDS } from "../src/shared/woven-taxonomy";

const DIMENSIONS = [
	{ w: 50, h: 20 },
	{ w: 12, h: 50 },
	{ w: 25, h: 60 },
	{ w: 15, h: 25 },
	{ w: 60, h: 25 },
] as const;

const SEAM_ALLOWANCES = [0, 3, 8, 20] as const;

describe("computeSewGuideGeometryMm", () => {
	test("resolveFixMethodForItem infers default fix method cleanly", () => {
		expect(resolveFixMethodForItem("double_end_main_label")).toBe("double_end_sew");
		expect(resolveFixMethodForItem("single_end_care_label")).toBe("top_sew");
		expect(resolveFixMethodForItem("single_end_main_label", "four_side_sew")).toBe(
			"four_side_sew",
		);
	});

	test("all 7 fix methods strictly stay inside label bounds without overlap", () => {
		for (const fixMethod of FIX_METHOD_IDS) {
			for (const { w, h } of DIMENSIONS) {
				for (const seamAllowanceMm of SEAM_ALLOWANCES) {
					const geom = computeSewGuideGeometryMm({
						widthMm: w,
						heightMm: h,
						fixMethod,
						seamAllowanceMm,
					});

					if (fixMethod === "heat_press") {
						expect(geom.edge).toBe("none");
						expect(geom.stitchLines).toHaveLength(0);
						expect(geom.seamZones).toHaveLength(0);
						expect(geom.seamBoundaryLines).toHaveLength(0);
						continue;
					}

					const expectedCount =
						fixMethod === "double_end_sew"
							? 2
							: fixMethod === "four_side_sew"
								? 4
								: 1;
					expect(geom.stitchLines).toHaveLength(expectedCount);
					expect(geom.seamZones).toHaveLength(expectedCount);
					expect(geom.seamBoundaryLines).toHaveLength(expectedCount);

					// Stitch lines must lie strictly inside (0, w) x (0, h)
					for (const line of geom.stitchLines) {
						expect(line.x1).toBeGreaterThan(0);
						expect(line.x1).toBeLessThan(w);
						expect(line.x2).toBeGreaterThan(0);
						expect(line.x2).toBeLessThan(w);
						expect(line.y1).toBeGreaterThan(0);
						expect(line.y1).toBeLessThan(h);
						expect(line.y2).toBeGreaterThan(0);
						expect(line.y2).toBeLessThan(h);
					}

					// Seam zones must lie within [0, w] x [0, h] with positive area
					for (const zone of geom.seamZones) {
						expect(zone.x).toBeGreaterThanOrEqual(0);
						expect(zone.y).toBeGreaterThanOrEqual(0);
						expect(zone.width).toBeGreaterThan(0);
						expect(zone.height).toBeGreaterThan(0);
						expect(zone.x + zone.width).toBeLessThanOrEqual(w + 1e-6);
						expect(zone.y + zone.height).toBeLessThanOrEqual(h + 1e-6);
					}

					// Opposite seam zones must never overlap
					const left = geom.seamZones.find((z) => z.side === "left");
					const right = geom.seamZones.find((z) => z.side === "right");
					if (left && right) {
						expect(left.x + left.width).toBeLessThan(right.x);
					}
					const top = geom.seamZones.find((z) => z.side === "top");
					const bottom = geom.seamZones.find((z) => z.side === "bottom");
					if (top && bottom) {
						expect(top.y + top.height).toBeLessThan(bottom.y);
					}
				}
			}
		}
	});

	test("50x20 double_end_sew defaults to realistic inset stitch and labeled seam zone", () => {
		const geom = computeSewGuideGeometryMm({
			widthMm: 50,
			heightMm: 20,
			fixMethod: "double_end_sew",
			seamAllowanceMm: 3,
		});
		expect(geom.stitchInsetMm).toBeGreaterThanOrEqual(1);
		expect(geom.stitchInsetMm).toBeLessThanOrEqual(2);
		expect(geom.seamZones[0]?.label).toBe("缝份 3mm");
		const leftStitch = geom.stitchLines.find((l) => l.side === "left")!;
		const rightStitch = geom.stitchLines.find((l) => l.side === "right")!;
		expect(leftStitch.x1).toBeCloseTo(geom.stitchInsetMm, 4);
		expect(rightStitch.x1).toBeCloseTo(50 - geom.stitchInsetMm, 4);
	});

	test("single-edge care label decouples stitchInsetMm from large seamAllowanceMm", () => {
		const geom = computeSewGuideGeometryMm({
			widthMm: 40,
			heightMm: 60,
			fixMethod: "top_sew",
			seamAllowanceMm: 8,
		});
		expect(geom.seamZones[0]?.height).toBeCloseTo(8, 4);
		expect(geom.seamZones[0]?.label).toBe("缝份 8mm");
		expect(geom.stitchInsetMm).toBeLessThanOrEqual(1.8);
		expect(geom.stitchLines[0]?.y1).toBeCloseTo(geom.stitchInsetMm, 4);
	});

	test("respects explicit sewGuideOffsetMm when provided", () => {
		const geom = computeSewGuideGeometryMm({
			widthMm: 25,
			heightMm: 60,
			fixMethod: "top_sew",
			seamAllowanceMm: 3,
			sewGuideOffsetMm: 6,
		});
		expect(geom.stitchInsetMm).toBeCloseTo(6, 4);
		expect(geom.stitchLines[0]?.y1).toBeCloseTo(6, 4);
	});
});

describe("computeFoldGuideGeometryMm", () => {
	test("resolveFoldMethodForItem infers from explicit, text, and materialType", async () => {
		const { resolveFoldMethodForItem } = await import("../src/shared/sew-guide-geometry");
		expect(resolveFoldMethodForItem("double_end_main_label", "m_fold")).toBe("m_fold");
		expect(resolveFoldMethodForItem("single_end_care_label", undefined, "直切平标")).toBe("straight_cut");
		expect(resolveFoldMethodForItem("single_end_care_label", undefined, "环折")).toBe("loop_fold");
		expect(resolveFoldMethodForItem("single_end_care_label", undefined, "对折")).toBe("center_fold");
		expect(resolveFoldMethodForItem("double_end_main_label")).toBe("end_fold");
		expect(resolveFoldMethodForItem("single_end_size_label")).toBe("straight_cut");
		expect(resolveFoldMethodForItem("single_end_care_label")).toBe("center_fold");
	});

	test("all 6 fold methods return accurate, strictly contained lines and clean labels", async () => {
		const { computeFoldGuideGeometryMm } = await import("../src/shared/sew-guide-geometry");

		// straight_cut ignores legacy foldBackMm
		const straight = computeFoldGuideGeometryMm({
			widthMm: 20,
			heightMm: 40,
			foldMethod: "straight_cut",
			fixMethod: "top_sew",
			foldBackMm: 6,
		});
		expect(straight.lines).toHaveLength(0);
		expect(straight.endFoldBackMm).toBe(0);
		expect(straight.label).toBe("");

		// end_fold produces left & right fold lines strictly inside (0, w)
		const endFold = computeFoldGuideGeometryMm({
			widthMm: 50,
			heightMm: 20,
			foldMethod: "end_fold",
			fixMethod: "double_end_sew",
			foldBackMm: 5,
		});
		expect(endFold.lines.map((l) => l.kind)).toEqual(["end_left", "end_right"]);
		expect(endFold.endFoldBackMm).toBe(5);
		expect(endFold.label).toBe("折位 5mm");
		for (const line of endFold.lines) {
			expect(line.x1).toBeGreaterThan(0);
			expect(line.x1).toBeLessThan(50);
		}

		// m_fold produces left, right, and center crease
		const mFold = computeFoldGuideGeometryMm({
			widthMm: 50,
			heightMm: 20,
			foldMethod: "m_fold",
			fixMethod: "top_sew",
			foldBackMm: 6,
		});
		expect(mFold.lines.map((l) => l.kind)).toEqual([
			"end_left",
			"end_right",
			"center_crease",
		]);

		// center_fold finished top_sew draws bottom fold edge (not cutting text)
		const centerFinished = computeFoldGuideGeometryMm({
			widthMm: 25,
			heightMm: 60,
			foldMethod: "center_fold",
			fixMethod: "top_sew",
		});
		expect(centerFinished.foldedEdgeSide).toBe("bottom");
		expect(centerFinished.label).toBe("底边对折（展开高 120mm）");
		expect(centerFinished.lines[0]?.y1).toBeGreaterThan(59);
		expect(centerFinished.lines[0]?.y1).toBeLessThan(60);

		// loop_fold expanded draws horizontal center crease at h/2
		const loopExpanded = computeFoldGuideGeometryMm({
			widthMm: 25,
			heightMm: 120,
			foldMethod: "loop_fold",
			fixMethod: "top_sew",
			expanded: true,
		});
		expect(loopExpanded.lines[0]?.kind).toBe("center_crease");
		expect(loopExpanded.lines[0]?.y1).toBe(60);
		expect(loopExpanded.label).toBe("环折中线");
	});
});

describe("deriveEditableRegionMm seam and sizePip clearance", () => {
	test("care label editable region clears top seam allowance", async () => {
		const { deriveEditableRegionMm } = await import("../src/shared/canvas-editable-region");
		const region = deriveEditableRegionMm("single_end_care_label", {
			materialType: "single_end_care_label",
			finishedWidthMm: 40,
			finishedHeightMm: 60,
			foldMethod: "中心折",
			sewPlacement: "侧缝 · 上边车缝",
			seamAllowanceMm: 8,
			safetyInsetMm: 3,
			sewGuideOffsetMm: 0,
			expandedWidthMm: 40,
			expandedHeightMm: 120,
			foldLineRatio: 0.5,
			material: "涤纶缎面洗标带",
			quantity: 50,
			moq: 50,
			leadTimeDaysMin: 7,
			leadTimeDaysMax: 12,
		});
		expect(region.top).toBeGreaterThanOrEqual(8);
		expect(region.top).toBeCloseTo(9, 3);
		expect(region.height).toBeGreaterThanOrEqual(45);
		expect(region.height).toBeCloseTo(48, 3);
	});

	test("size label editable region sits cleanly between top seam allowance and sizePip visible height", async () => {
		const { deriveEditableRegionMm } = await import("../src/shared/canvas-editable-region");
		for (const [w, h] of [
			[15, 25],
			[18, 35],
		] as const) {
			const region = deriveEditableRegionMm("single_end_size_label", {
				materialType: "single_end_size_label",
				finishedWidthMm: w,
				finishedHeightMm: h,
				foldMethod: "直切",
				sewPlacement: "后领偏左 · 上边车缝",
				seamAllowanceMm: 3,
				sizePipMm: 18,
				safetyInsetMm: 3,
				sewGuideOffsetMm: 0,
				expandedWidthMm: w,
				expandedHeightMm: h,
				foldLineRatio: 0.5,
				material: "缎面标签",
				quantity: 50,
				moq: 50,
				leadTimeDaysMin: 7,
				leadTimeDaysMax: 12,
			});
			expect(region.top).toBeGreaterThanOrEqual(3);
			expect(region.top + region.height).toBeLessThanOrEqual(18);
			expect(region.height).toBeGreaterThanOrEqual(12);
		}
	});
});
