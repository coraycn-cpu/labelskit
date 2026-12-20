import { describe, expect, test } from "bun:test";
import { blankLabelAdminMillimeterFields } from "../src/shared/sewing-spec";
import { foldFixDiagram } from "../src/shared/fold-fix-diagram";
import {
	FIX_METHOD_IDS,
	sewGuideEdgeForFix,
} from "../src/shared/woven-taxonomy";

describe("blank label admin fields", () => {
	test("shows size pip only for size labels", () => {
		expect(
			blankLabelAdminMillimeterFields("size", "straight_cut").map((f) => f.key),
		).toEqual(["sizePipMm", "foldBackMm", "seamAllowanceMm"]);
		expect(
			blankLabelAdminMillimeterFields("main", "end_fold").map((f) => f.key),
		).toEqual(["foldBackMm", "seamAllowanceMm"]);
		expect(
			blankLabelAdminMillimeterFields("main", "straight_cut").map((f) => f.key),
		).toEqual(["seamAllowanceMm"]);
		expect(
			blankLabelAdminMillimeterFields("care", "center_fold").map((f) => f.label),
		).toEqual(["中心折位置 (mm，距顶)", "顶缝余量 (mm)"]);
	});

	test("covers left, right, and bottom fix methods", () => {
		expect(FIX_METHOD_IDS).toContain("left_end_sew");
		expect(FIX_METHOD_IDS).toContain("right_end_sew");
		expect(FIX_METHOD_IDS).toContain("bottom_sew");
		expect(sewGuideEdgeForFix("left_end_sew")).toBe("left");
		expect(sewGuideEdgeForFix("right_end_sew")).toBe("right");
		expect(sewGuideEdgeForFix("bottom_sew")).toBe("bottom");
		expect(foldFixDiagram("straight_cut", "left_end_sew").sewLines[0]?.x1).toBe(
			0.08,
		);
		expect(foldFixDiagram("straight_cut", "right_end_sew").sewLines[0]?.x1).toBe(
			0.92,
		);
		expect(foldFixDiagram("straight_cut", "bottom_sew").sewLines[0]?.y1).toBe(
			0.92,
		);
	});
});
