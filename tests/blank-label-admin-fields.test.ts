import { describe, expect, test } from "bun:test";
import {
	blankLabelAdminMillimeterFields,
	defaultTemplateSewingSpec,
	normalizeTemplateSewingSpec,
	parseSizeLabelMm,
	recommendedDimensionsForTaxonomy,
} from "../src/shared/sewing-spec";
import {
	detectSampleReferenceMismatch,
	extractSampleAssetFileName,
} from "../src/shared/sample-analysis";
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
		expect(
			blankLabelAdminMillimeterFields("main", "end_fold").map((f) => f.label),
		).toEqual(["折位余量 (mm)", "缝份 (mm)"]);
	});

	test("uses horizontal printable defaults for main labels and parses legacy defaultSize", () => {
		const main = defaultTemplateSewingSpec("double_end_main_label");
		expect(main.finishedWidthMm).toBe(50);
		expect(main.finishedHeightMm).toBe(18);
		expect(main.finishedWidthMm).toBeGreaterThan(main.finishedHeightMm);
		expect(parseSizeLabelMm("50×15mm")).toEqual({ widthMm: 50, heightMm: 15 });
		expect(parseSizeLabelMm("invalid")).toBeNull();
		const normalized = normalizeTemplateSewingSpec(
			"double_end_main_label",
			{},
			{ defaultSize: "55×18mm", defaultSewPlacement: "后领标" },
		);
		expect(normalized.finishedWidthMm).toBe(55);
		expect(normalized.finishedHeightMm).toBe(18);
		const rec = recommendedDimensionsForTaxonomy({
			labelKind: "care",
			wovenFoldMethod: "straight_cut",
			fixMethod: "top_sew",
			installPlacement: "side_seam",
		});
		expect(rec.finishedWidthMm).toBe(22);
		expect(rec.finishedHeightMm).toBe(60);
		expect(rec.foldBackMm).toBe(0);
	});

	test("extracts uploaded filename and detects care sample attached to main/size label", () => {
		const key =
			"blank-labels/tpl-1/physical-case/v2/54b93089-24d5-4ac2-8ac2-50feb5f8aa5d-care-photo.jpg";
		expect(extractSampleAssetFileName(key)).toBe("care-photo.jpg");
		expect(extractSampleAssetFileName(null)).toBe("");
		expect(
			detectSampleReferenceMismatch("main", {
				assetKey: key,
				composition: "92%人棉 8%氨纶",
			}),
		).toContain("洗水标");
		expect(
			detectSampleReferenceMismatch("size", {
				assetKey: key,
				printedText: "洗涤说明\n最高洗涤温度30℃",
			}),
		).toContain("码标");
		expect(
			detectSampleReferenceMismatch("care", {
				assetKey: key,
				composition: "92%人棉 8%氨纶",
			}),
		).toBeNull();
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
