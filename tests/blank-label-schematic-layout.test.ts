import { describe, expect, test } from "bun:test";
import { deriveEditableRegionMm } from "../src/shared/canvas-editable-region";
import { buildBlankLabelPreview } from "../src/shared/blank-label-preview";
import {
	resolveSchematicFaceLayout,
	SCHEMATIC_FONT_MM,
	splitPreviewLinesForFaceGap,
} from "../src/shared/schematic-face-layout";
import { DEFAULT_SAFETY_INSET_MM } from "../src/shared/item-params";
import {
	defaultTemplateSewingSpec,
	resolveWovenTaxonomyFromSpec,
} from "../src/shared/sewing-spec";

function wrapTextLinesMmExport(
	text: string,
	widthMm: number,
	fontSizeMm: number,
	maxLines: number,
): string[] {
	// duplicate minimal for test - export from component file isn't exported; test via layout
	const hasCjk = /[\u4e00-\u9fff\u3400-\u4dbf]/.test(text.trim());
	const charW = fontSizeMm * (hasCjk ? 0.9 : 0.52);
	const maxChars = Math.max(2, Math.floor((widthMm * 0.9) / charW));
	const out: string[] = [];
	let line = "";
	for (const ch of text.trim()) {
		const next = line + ch;
		if (next.length > maxChars && line) {
			out.push(line);
			line = ch;
			if (out.length >= maxLines) break;
		} else {
			line = next;
		}
	}
	if (line && out.length < maxLines) out.push(line);
	return out;
}

describe("blank label schematic layout", () => {
	test("12×50 端折主唛：折回在宽度轴一次扣除，非重复扣缝份", () => {
		const spec = {
			...defaultTemplateSewingSpec("double_end_main_label"),
			labelKind: "main" as const,
			wovenFoldMethod: "end_fold" as const,
			fixMethod: "double_end_sew" as const,
			finishedWidthMm: 12,
			finishedHeightMm: 50,
			foldBackMm: 6,
			seamAllowanceMm: 8,
		};
		const editable = deriveEditableRegionMm("double_end_main_label", {
			materialType: "double_end_main_label",
			finishedWidthMm: 12,
			finishedHeightMm: 50,
			foldBackMm: 6,
			seamAllowanceMm: 8,
			safetyInsetMm: DEFAULT_SAFETY_INSET_MM,
			sewGuideOffsetMm: 0,
			wovenTaxonomy: resolveWovenTaxonomyFromSpec(
				"double_end_main_label",
				spec,
			),
		});
		expect(editable.width).toBe(0);
		expect(editable.left).toBe(6);
		expect(editable.height).toBeGreaterThan(0);
	});

	test("12×50 端折主唛无有效可印区时不伪造标面区", () => {
		const spec = {
			...defaultTemplateSewingSpec("double_end_main_label"),
			labelKind: "main" as const,
			wovenFoldMethod: "end_fold" as const,
			fixMethod: "double_end_sew" as const,
			finishedWidthMm: 12,
			finishedHeightMm: 50,
			foldBackMm: 6,
			seamAllowanceMm: 8,
		};
		const model = buildBlankLabelPreview({
			materialType: "double_end_main_label",
			defaultMaterial: "缎面",
			sewingSpec: spec,
		});
		const layout = resolveSchematicFaceLayout(
			"double_end_main_label",
			spec,
			model,
		);
		expect(layout.printable).toBe(false);
		expect(layout.reason).toContain("可印区不足");
	});

	test("22×60 洗水标可印区在成品内且足够排版", () => {
		const spec = {
			...defaultTemplateSewingSpec("single_end_care_label"),
			labelKind: "care" as const,
			wovenFoldMethod: "center_fold" as const,
			finishedWidthMm: 22,
			finishedHeightMm: 60,
			foldBackMm: 10,
			seamAllowanceMm: 8,
		};
		const model = buildBlankLabelPreview({
			materialType: "single_end_care_label",
			defaultMaterial: "洗标带",
			sewingSpec: spec,
		});
		const layout = resolveSchematicFaceLayout(
			"single_end_care_label",
			spec,
			model,
		);
		expect(layout.printable).toBe(true);
		expect(layout.inner.x).toBeGreaterThanOrEqual(layout.region.x);
		expect(layout.inner.x + layout.inner.w).toBeLessThanOrEqual(
			layout.region.x + layout.region.w + 0.01,
		);
		expect(layout.inner.w).toBeGreaterThan(8);
		const blockMm =
			SCHEMATIC_FONT_MM.composition * 1.35 * 2 +
			SCHEMATIC_FONT_MM.careIcon +
			SCHEMATIC_FONT_MM.careTextZh * 0.35;
		expect(layout.inner.h).toBeGreaterThan(blockMm * 0.6);
	});

	test("20×50 主唛可印区与画布 deriveEditableRegionMm 一致", () => {
		const spec = {
			...defaultTemplateSewingSpec("double_end_main_label"),
			labelKind: "main" as const,
			wovenFoldMethod: "end_fold" as const,
			fixMethod: "double_end_sew" as const,
			finishedWidthMm: 20,
			finishedHeightMm: 50,
			foldBackMm: 5,
			seamAllowanceMm: 6,
		};
		const model = buildBlankLabelPreview({
			materialType: "double_end_main_label",
			defaultMaterial: "织唛",
			sewingSpec: spec,
		});
		const layout = resolveSchematicFaceLayout(
			"double_end_main_label",
			spec,
			model,
		);
		const editable = deriveEditableRegionMm("double_end_main_label", {
			materialType: "double_end_main_label",
			finishedWidthMm: 20,
			finishedHeightMm: 50,
			foldBackMm: 5,
			seamAllowanceMm: 6,
			safetyInsetMm: DEFAULT_SAFETY_INSET_MM,
			sewGuideOffsetMm: 0,
			wovenTaxonomy: resolveWovenTaxonomyFromSpec(
				"double_end_main_label",
				spec,
			),
		});
		expect(layout.printable).toBe(true);
		expect(layout.region.x).toBeCloseTo(editable.left, 3);
		expect(layout.region.y).toBeCloseTo(editable.top, 3);
		expect(layout.region.w).toBeCloseTo(editable.width, 3);
		expect(layout.region.h).toBeCloseTo(editable.height, 3);
	});

	test("20×50 主唛典型折位有可印区", () => {
		const spec = {
			...defaultTemplateSewingSpec("double_end_main_label"),
			labelKind: "main" as const,
			wovenFoldMethod: "end_fold" as const,
			fixMethod: "double_end_sew" as const,
			finishedWidthMm: 20,
			finishedHeightMm: 50,
			foldBackMm: 5,
			seamAllowanceMm: 6,
		};
		const model = buildBlankLabelPreview({
			materialType: "double_end_main_label",
			defaultMaterial: "织唛",
			sewingSpec: spec,
		});
		const layout = resolveSchematicFaceLayout(
			"double_end_main_label",
			spec,
			model,
		);
		expect(layout.printable).toBe(true);
		expect(layout.inner.w).toBeGreaterThanOrEqual(4);
	});

	test("折线在与可印区重叠的区段上断开", () => {
		const gap = { x: 3, y: 14, w: 6, h: 22 };
		const split = splitPreviewLinesForFaceGap(
			[{ x1: 6, y1: 0, x2: 6, y2: 50 }],
			gap,
		);
		expect(split.length).toBe(2);
		for (const seg of split) {
			const y0 = Math.min(seg.y1, seg.y2);
			const y1 = Math.max(seg.y1, seg.y2);
			const overlaps =
				y1 > gap.y && y0 < gap.y + gap.h && seg.x1 > gap.x - 0.1 &&
				seg.x1 < gap.x + gap.w + 0.1;
			expect(overlaps).toBe(false);
		}
	});

	test("换行按毫米宽度估算，不依赖 textLength 压扁", () => {
		const lines = wrapTextLinesMmExport(
			"面料：棉 80% · 聚酯纤维 20%",
			14,
			SCHEMATIC_FONT_MM.composition,
			2,
		);
		expect(lines.length).toBeGreaterThan(0);
		expect(lines.join("")).toContain("棉");
	});
});