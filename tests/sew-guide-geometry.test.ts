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
		expect(geom.seamZones[0]?.label).toBe("车缝位 3mm");
		const leftStitch = geom.stitchLines.find((l) => l.side === "left")!;
		const rightStitch = geom.stitchLines.find((l) => l.side === "right")!;
		expect(leftStitch.x1).toBeCloseTo(geom.stitchInsetMm, 4);
		expect(rightStitch.x1).toBeCloseTo(50 - geom.stitchInsetMm, 4);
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
