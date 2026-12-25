/**
 * 后台空白标规格预览几何。坐标单位为毫米，相对成品左上角。
 * 空白标规格几何（折/缝/车缝/安装位）；标面内容由 admin 示意图组件叠加，不读客户画布。
 */

import type { ProductTemplateRecord } from "./template-admin";
import { resolveWovenTaxonomyFromSpec } from "./sewing-spec";
import { resolveSchematicFaceLayout } from "./schematic-face-layout";
import {
	computeFoldGuideGeometryMm,
	computeSewGuideGeometryMm,
} from "./sew-guide-geometry";
import {
	FIX_METHOD_LABELS,
	INSTALL_PLACEMENT_LABELS,
	LABEL_KIND_LABELS,
	WOVEN_FOLD_LABELS,
	sewGuideEdgeForFix,
	type FixMethod,
	type InstallPlacement,
	type LabelKind,
	type SewGuideEdge,
	type WovenFoldMethod,
} from "./woven-taxonomy";

export interface PreviewLine {
	x1: number;
	y1: number;
	x2: number;
	y2: number;
	dashed?: boolean;
}

export interface PreviewRect {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface BlankLabelPreviewModel {
	labelKind: LabelKind;
	fold: WovenFoldMethod;
	fix: FixMethod;
	install: InstallPlacement;
	widthMm: number;
	heightMm: number;
	foldBackMm: number;
	sizePipMm: number;
	seamAllowanceMm: number;
	summary: string;
	foldLines: PreviewLine[];
	foldBands: PreviewRect[];
	foldLabel: string;
	sewLines: PreviewLine[];
	seamLines: PreviewLine[];
	seamZones: PreviewRect[];
	pipLine: PreviewLine | null;
	pressZone: PreviewRect | null;
	sewEdge: SewGuideEdge;
}

function clampMm(value: number, max: number): number {
	if (!Number.isFinite(value) || value <= 0) return 0;
	return Math.min(value, Math.max(0, max));
}

export function buildBlankLabelPreview(
	template: Pick<ProductTemplateRecord, "materialType" | "sewingSpec" | "defaultMaterial">,
): BlankLabelPreviewModel {
	const spec = template.sewingSpec;
	const taxonomy = resolveWovenTaxonomyFromSpec(template.materialType, spec);
	const widthMm = Math.max(1, spec.finishedWidthMm || 1);
	const heightMm = Math.max(1, spec.finishedHeightMm || 1);
	const foldBackMm = spec.foldBackMm ?? 0;
	const sizePipMm = taxonomy.labelKind === "size" ? (spec.sizePipMm ?? 0) : 0;
	const seamAllowanceMm = spec.seamAllowanceMm ?? 0;

	const foldGeom = computeFoldGuideGeometryMm({
		widthMm,
		heightMm,
		foldMethod: taxonomy.wovenFoldMethod,
		fixMethod: taxonomy.fixMethod,
		foldBackMm,
	});
	const foldLines: PreviewLine[] = foldGeom.lines.map((l) => ({
		x1: l.x1,
		y1: l.y1,
		x2: l.x2,
		y2: l.y2,
		dashed: true,
	}));
	const foldBands: PreviewRect[] =
		foldGeom.endFoldBackMm > 0
			? [
					{ x: 0, y: 0, w: foldGeom.endFoldBackMm, h: heightMm },
					{
						x: widthMm - foldGeom.endFoldBackMm,
						y: 0,
						w: foldGeom.endFoldBackMm,
						h: heightMm,
					},
				]
			: [];

	const sewGeom = computeSewGuideGeometryMm({
		widthMm,
		heightMm,
		fixMethod: taxonomy.fixMethod,
		foldBackMm,
		seamAllowanceMm,
	});
	const sewLines: PreviewLine[] = sewGeom.stitchLines.map((l) => ({
		x1: l.x1,
		y1: l.y1,
		x2: l.x2,
		y2: l.y2,
	}));
	const seamLines: PreviewLine[] = sewGeom.seamBoundaryLines.map((l) => ({
		x1: l.x1,
		y1: l.y1,
		x2: l.x2,
		y2: l.y2,
		dashed: true,
	}));
	const seamZones: PreviewRect[] = sewGeom.seamZones.map((z) => ({
		x: z.x,
		y: z.y,
		w: z.width,
		h: z.height,
	}));
	const pressZone: PreviewRect | null =
		sewGeom.edge === "none"
			? {
					x: widthMm * 0.1,
					y: heightMm * 0.14,
					w: widthMm * 0.8,
					h: heightMm * 0.72,
				}
			: null;

	const pip = clampMm(sizePipMm, heightMm);

	return {
		labelKind: taxonomy.labelKind,
		fold: taxonomy.wovenFoldMethod,
		fix: taxonomy.fixMethod,
		install: taxonomy.installPlacement,
		widthMm,
		heightMm,
		foldBackMm,
		sizePipMm: pip,
		seamAllowanceMm,
		summary: [
			LABEL_KIND_LABELS[taxonomy.labelKind],
			template.defaultMaterial.trim() || "未选材质",
			WOVEN_FOLD_LABELS[taxonomy.wovenFoldMethod],
			FIX_METHOD_LABELS[taxonomy.fixMethod],
			INSTALL_PLACEMENT_LABELS[taxonomy.installPlacement],
			`${widthMm}×${heightMm} mm`,
		].join(" · "),
		foldLines,
		foldBands,
		foldLabel: foldGeom.label,
		sewLines,
		seamLines,
		seamZones,
		pipLine:
			pip > 0
				? { x1: 0, y1: pip, x2: widthMm, y2: pip, dashed: true }
				: null,
		pressZone,
		sewEdge: sewGuideEdgeForFix(taxonomy.fixMethod),
	};
}

export {
	resolveSchematicFaceLayout,
	schematicFoldLineGapMm,
	splitPreviewLinesForFaceGap,
	SCHEMATIC_FONT_MM,
	SCHEMATIC_NO_PRINTABLE_MSG,
} from "./schematic-face-layout";

/** @deprecated 请用 resolveSchematicFaceLayout */
export function schematicFaceRegionMm(
	materialType: import("./catalog").MaterialType,
	spec: import("./sewing-spec").TemplateSewingSpecValues,
	model: BlankLabelPreviewModel,
): PreviewRect {
	return resolveSchematicFaceLayout(materialType, spec, model).region;
}

/** 等比例放大示意图（px/mm 一致），不拉伸成品宽高。 */
export function schematicDisplayScale(
	model: BlankLabelPreviewModel,
	maxW: number,
	maxH: number,
	opts?: { maxPxPerMm?: number },
): number {
	const cap = opts?.maxPxPerMm ?? 14;
	return Math.min(maxW / model.widthMm, maxH / model.heightMm, cap);
}

export function installMarker(
	install: InstallPlacement,
): { x: number; y: number; w: number; h: number } {
	switch (install) {
		case "side_seam":
			return { x: 156, y: 108, w: 12, h: 42 };
		case "hem":
			return { x: 86, y: 184, w: 28, h: 12 };
		case "sleeve":
			return { x: 28, y: 78, w: 16, h: 28 };
		case "waist":
			return { x: 84, y: 168, w: 32, h: 12 };
		default:
			return { x: 82, y: 36, w: 36, h: 14 };
	}
}
