import { describe, expect, test } from "bun:test";
import {
	buildBlankLabelPreview,
	installMarker,
	schematicDisplayScale,
	schematicFaceRegionMm,
} from "../src/shared/blank-label-preview";
import { defaultTemplateSewingSpec } from "../src/shared/sewing-spec";

function template(
	materialType: "double_end_main_label" | "single_end_size_label" | "single_end_care_label",
	patch: Record<string, unknown> = {},
) {
	return {
		materialType,
		defaultMaterial: "缎面标签",
		sewingSpec: { ...defaultTemplateSewingSpec(materialType), ...patch },
	};
}

describe("blank label preview", () => {
	test("scales to finished size and keeps size pip on size labels only", () => {
		const size = buildBlankLabelPreview(
			template("single_end_size_label", {
				labelKind: "size",
				finishedWidthMm: 15,
				finishedHeightMm: 25,
				sizePipMm: 18,
				foldBackMm: 6,
				seamAllowanceMm: 3,
			}),
		);
		expect(size.widthMm).toBe(15);
		expect(size.heightMm).toBe(25);
		expect(size.sizePipMm).toBe(18);
		expect(size.pipLine?.y1).toBe(18);
		expect(size.seamLines.length).toBeGreaterThan(0);

		const care = buildBlankLabelPreview(
			template("single_end_care_label", {
				labelKind: "care",
				wovenFoldMethod: "center_fold",
				fixMethod: "top_sew",
				installPlacement: "back_neck",
				finishedWidthMm: 22,
				finishedHeightMm: 60,
				foldBackMm: 10,
				sizePipMm: 18,
				seamAllowanceMm: 8,
			}),
		);
		expect(care.sizePipMm).toBe(0);
		expect(care.pipLine).toBeNull();
		expect(care.foldLines[0]?.y1).toBe(10);
		expect(care.sewLines[0]?.y1).toBeLessThan(4);
		expect(care.summary).toContain("后领标");
		expect(care.summary).not.toContain("洗水符号");

		const straightCare = buildBlankLabelPreview(
			template("single_end_care_label", {
				labelKind: "care",
				wovenFoldMethod: "straight_cut",
				fixMethod: "top_sew",
				foldBackMm: 10,
				seamAllowanceMm: 8,
			}),
		);
		expect(straightCare.foldBands).toHaveLength(0);
		expect(straightCare.foldLines).toHaveLength(0);
	});

	test("draws each fix method on its own edge", () => {
		const base = template("double_end_main_label", {
			labelKind: "main",
			wovenFoldMethod: "straight_cut",
			finishedWidthMm: 20,
			finishedHeightMm: 40,
			seamAllowanceMm: 4,
		});
		const left = buildBlankLabelPreview({
			...base,
			sewingSpec: { ...base.sewingSpec, fixMethod: "left_end_sew" },
		});
		const right = buildBlankLabelPreview({
			...base,
			sewingSpec: { ...base.sewingSpec, fixMethod: "right_end_sew" },
		});
		const bottom = buildBlankLabelPreview({
			...base,
			sewingSpec: { ...base.sewingSpec, fixMethod: "bottom_sew" },
		});
		const both = buildBlankLabelPreview({
			...base,
			sewingSpec: { ...base.sewingSpec, fixMethod: "double_end_sew" },
		});
		const four = buildBlankLabelPreview({
			...base,
			sewingSpec: { ...base.sewingSpec, fixMethod: "four_side_sew" },
		});
		const heat = buildBlankLabelPreview({
			...base,
			sewingSpec: { ...base.sewingSpec, fixMethod: "heat_press" },
		});
		expect(left.sewLines).toHaveLength(1);
		expect(left.sewLines[0]?.x1).toBeLessThan(4);
		expect(left.seamLines[0]?.x1).toBe(4);
		expect(right.sewLines[0]?.x1).toBeGreaterThan(10);
		expect(bottom.sewLines[0]?.y1).toBeGreaterThan(20);
		expect(both.sewLines).toHaveLength(2);
		expect(four.sewLines).toHaveLength(4);
		expect(heat.sewLines).toHaveLength(0);
		expect(heat.pressZone).not.toBeNull();
		expect(heat.seamLines).toHaveLength(0);
	});

	test("moves the garment marker with install placement", () => {
		expect(installMarker("back_neck").y).toBeLessThan(installMarker("side_seam").y);
		expect(installMarker("hem").y).toBeGreaterThan(installMarker("waist").y);
		expect(installMarker("sleeve").x).toBeLessThan(installMarker("back_neck").x);
	});

	test("schematic face region stays inside fold bands and bumps scale for narrow main labels", () => {
		const main = buildBlankLabelPreview(
			template("double_end_main_label", {
				labelKind: "main",
				wovenFoldMethod: "end_fold",
				fixMethod: "double_end_sew",
				finishedWidthMm: 12,
				finishedHeightMm: 50,
				foldBackMm: 6,
				seamAllowanceMm: 8,
			}),
		);
		const spec = template("double_end_main_label").sewingSpec;
		const face = schematicFaceRegionMm(
			"double_end_main_label",
			{ ...spec, finishedWidthMm: 12, finishedHeightMm: 50, foldBackMm: 6, seamAllowanceMm: 8 },
			main,
		);
		expect(face.x + face.w).toBeLessThanOrEqual(main.widthMm);
		expect(face.y + face.h).toBeLessThanOrEqual(main.heightMm);
		expect(face.w).toBeGreaterThan(0);
		const scale = schematicDisplayScale(main, 220, 200);
		expect(scale).toBeGreaterThanOrEqual(4);
		expect(scale * main.widthMm).toBeGreaterThanOrEqual(48);

		const careTpl = template("single_end_care_label", {
			labelKind: "care",
			wovenFoldMethod: "center_fold",
			finishedWidthMm: 22,
			finishedHeightMm: 60,
			foldBackMm: 10,
			seamAllowanceMm: 8,
		});
		const care = buildBlankLabelPreview(careTpl);
		const careFace = schematicFaceRegionMm(
			"single_end_care_label",
			careTpl.sewingSpec,
			care,
		);
		expect(careFace.h).toBeGreaterThan(10);
		expect(careFace.w).toBeGreaterThan(8);
	});
});
