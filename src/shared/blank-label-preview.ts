/**
 * 后台空白标规格预览几何。坐标单位为毫米，相对成品左上角。
 * 空白标规格几何（折/缝/车缝/安装位）；标面内容由 admin 示意图组件叠加，不读客户画布。
 */

import type { MaterialType } from "./catalog";
import {
	deriveEditableRegionMm,
	hasPrintableEditableRegion,
} from "./canvas-editable-region";
import type { DesignItemParams } from "./design";
import { DEFAULT_SAFETY_INSET_MM } from "./item-params";
import type { ProductTemplateRecord } from "./template-admin";
import {
	resolveWovenTaxonomyFromSpec,
	type TemplateSewingSpecValues,
} from "./sewing-spec";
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
	sewLines: PreviewLine[];
	seamLines: PreviewLine[];
	pipLine: PreviewLine | null;
	pressZone: PreviewRect | null;
	sewEdge: SewGuideEdge;
}

function clampMm(value: number, max: number): number {
	if (!Number.isFinite(value) || value <= 0) return 0;
	return Math.min(value, Math.max(0, max));
}

function foldGeometry(
	labelKind: LabelKind,
	fold: WovenFoldMethod,
	widthMm: number,
	heightMm: number,
	foldBackMm: number,
): { foldLines: PreviewLine[]; foldBands: PreviewRect[] } {
	const foldLines: PreviewLine[] = [];
	const foldBands: PreviewRect[] = [];
	const back = clampMm(foldBackMm, Math.min(widthMm, heightMm) / 2);

	if (fold === "center_fold") {
		const y =
			foldBackMm > 0 && foldBackMm < heightMm ? foldBackMm : heightMm / 2;
		foldLines.push({ x1: 0, y1: y, x2: widthMm, y2: y, dashed: true });
		return { foldLines, foldBands };
	}

	if (fold === "straight_cut") {
		if (labelKind === "size" && back > 0) {
			foldBands.push({
				x: 0,
				y: 0,
				w: widthMm,
				h: Math.min(back, heightMm * 0.35),
			});
		}
		return { foldLines, foldBands };
	}

	const inset =
		back > 0
			? back
			: fold === "manhattan_fold"
				? widthMm * 0.25
				: fold === "loop_fold"
					? widthMm * 0.15
					: fold === "m_fold"
						? widthMm * 0.22
						: widthMm * 0.18;

	if (fold === "m_fold") {
		foldLines.push(
			{ x1: inset, y1: 0, x2: inset, y2: heightMm, dashed: true },
			{ x1: widthMm / 2, y1: 0, x2: widthMm / 2, y2: heightMm, dashed: true },
			{ x1: widthMm - inset, y1: 0, x2: widthMm - inset, y2: heightMm, dashed: true },
		);
		return { foldLines, foldBands };
	}

	foldLines.push(
		{ x1: inset, y1: 0, x2: inset, y2: heightMm, dashed: true },
		{ x1: widthMm - inset, y1: 0, x2: widthMm - inset, y2: heightMm, dashed: true },
	);
	if (back > 0 && (fold === "end_fold" || fold === "loop_fold" || fold === "manhattan_fold")) {
		foldBands.push(
			{ x: 0, y: 0, w: back, h: heightMm },
			{ x: widthMm - back, y: 0, w: back, h: heightMm },
		);
	}
	return { foldLines, foldBands };
}

function sewGeometry(
	fix: FixMethod,
	widthMm: number,
	heightMm: number,
	seamAllowanceMm: number,
): { sewLines: PreviewLine[]; seamLines: PreviewLine[]; pressZone: PreviewRect | null } {
	const edge = sewGuideEdgeForFix(fix);
	const seam = clampMm(seamAllowanceMm, Math.min(widthMm, heightMm) * 0.4);
	const inset = Math.min(widthMm, heightMm) * 0.06;
	const sewLines: PreviewLine[] = [];
	const seamLines: PreviewLine[] = [];

	if (edge === "none") {
		return {
			sewLines,
			seamLines,
			pressZone: {
				x: widthMm * 0.1,
				y: heightMm * 0.14,
				w: widthMm * 0.8,
				h: heightMm * 0.72,
			},
		};
	}

	const topY = inset;
	if (edge === "top" || edge === "four") {
		sewLines.push({ x1: widthMm * 0.08, y1: topY, x2: widthMm * 0.92, y2: topY });
		if (seam > 0) seamLines.push({ x1: 0, y1: seam, x2: widthMm, y2: seam, dashed: true });
	}
	if (edge === "bottom" || edge === "four") {
		sewLines.push({
			x1: widthMm * 0.08,
			y1: heightMm - inset,
			x2: widthMm * 0.92,
			y2: heightMm - inset,
		});
		if (seam > 0) {
			seamLines.push({ x1: 0, y1: heightMm - seam, x2: widthMm, y2: heightMm - seam, dashed: true });
		}
	}
	if (edge === "left" || edge === "both_ends" || edge === "four") {
		sewLines.push({ x1: inset, y1: heightMm * 0.18, x2: inset, y2: heightMm * 0.82 });
		if (seam > 0) seamLines.push({ x1: seam, y1: 0, x2: seam, y2: heightMm, dashed: true });
	}
	if (edge === "right" || edge === "both_ends" || edge === "four") {
		sewLines.push({
			x1: widthMm - inset,
			y1: heightMm * 0.18,
			x2: widthMm - inset,
			y2: heightMm * 0.82,
		});
		if (seam > 0) {
			seamLines.push({
				x1: widthMm - seam,
				y1: 0,
				x2: widthMm - seam,
				y2: heightMm,
				dashed: true,
			});
		}
	}

	return { sewLines, seamLines, pressZone: null };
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
	const folds = foldGeometry(
		taxonomy.labelKind,
		taxonomy.wovenFoldMethod,
		widthMm,
		heightMm,
		foldBackMm,
	);
	const sews = sewGeometry(
		taxonomy.fixMethod,
		widthMm,
		heightMm,
		seamAllowanceMm,
	);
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
		foldLines: folds.foldLines,
		foldBands: folds.foldBands,
		sewLines: sews.sewLines,
		seamLines: sews.seamLines,
		pipLine:
			pip > 0
				? { x1: 0, y1: pip, x2: widthMm, y2: pip, dashed: true }
				: null,
		pressZone: sews.pressZone,
		sewEdge: sewGuideEdgeForFix(taxonomy.fixMethod),
	};
}

function previewParamsForEditableRegion(
	materialType: MaterialType,
	spec: TemplateSewingSpecValues,
	model: BlankLabelPreviewModel,
): DesignItemParams {
	const taxonomy = resolveWovenTaxonomyFromSpec(materialType, spec);
	return {
		materialType,
		finishedWidthMm: model.widthMm,
		finishedHeightMm: model.heightMm,
		foldBackMm: model.foldBackMm,
		sizePipMm: model.sizePipMm,
		seamAllowanceMm: model.seamAllowanceMm,
		wovenTaxonomy: taxonomy,
		safetyInsetMm: DEFAULT_SAFETY_INSET_MM,
		sewGuideOffsetMm: 0,
	} as DesignItemParams;
}

function insetRectFromFoldBands(
	model: BlankLabelPreviewModel,
	rect: PreviewRect,
): PreviewRect {
	let { x, y, w, h } = rect;
	for (const band of model.foldBands) {
		if (band.x <= 0.001) {
			const edge = band.x + band.w;
			if (edge > x) {
				const cut = edge - x;
				x = edge;
				w -= cut;
			}
		}
		if (band.x + band.w >= model.widthMm - 0.001) {
			const edge = band.x;
			if (edge < x + w) {
				w = edge - x;
			}
		}
		if (band.y <= 0.001) {
			const edge = band.y + band.h;
			if (edge > y) {
				const cut = edge - y;
				y = edge;
				h -= cut;
			}
		}
		if (band.y + band.h >= model.heightMm - 0.001) {
			const edge = band.y;
			if (edge < y + h) {
				h = edge - y;
			}
		}
	}
	return {
		x,
		y,
		w: Math.max(0, w),
		h: Math.max(0, h),
	};
}

function insetRectFromSeamAllowance(
	model: BlankLabelPreviewModel,
	rect: PreviewRect,
): PreviewRect {
	const seam = model.seamAllowanceMm;
	if (seam <= 0 || model.sewEdge === "none") return rect;
	let { x, y, w, h } = rect;
	const edge = model.sewEdge;
	if (edge === "top" || edge === "four") {
		const newY = Math.max(y, seam);
		h = Math.max(0, h - (newY - y));
		y = newY;
	}
	if (edge === "bottom" || edge === "four") {
		h = Math.max(0, Math.min(h, model.heightMm - seam - y));
	}
	if (edge === "left" || edge === "both_ends" || edge === "four") {
		const newX = Math.max(x, seam);
		w = Math.max(0, w - (newX - x));
		x = newX;
	}
	if (edge === "right" || edge === "both_ends" || edge === "four") {
		w = Math.max(0, Math.min(w, model.widthMm - seam - x));
	}
	return { x, y, w, h };
}

/** 后台示意图中标面内容应落在此矩形内（毫米，相对成品左上角）。 */
export function schematicFaceRegionMm(
	materialType: MaterialType,
	spec: TemplateSewingSpecValues,
	model: BlankLabelPreviewModel,
): PreviewRect {
	const params = previewParamsForEditableRegion(materialType, spec, model);
	const editable = deriveEditableRegionMm(materialType, params);
	let rect: PreviewRect;
	if (
		hasPrintableEditableRegion(
			editable,
			model.widthMm,
			model.heightMm,
		)
	) {
		rect = {
			x: editable.left,
			y: editable.top,
			w: editable.width,
			h: editable.height,
		};
	} else {
		const s = DEFAULT_SAFETY_INSET_MM;
		rect = {
			x: s,
			y: s,
			w: Math.max(1, model.widthMm - 2 * s),
			h: Math.max(1, model.heightMm - 2 * s),
		};
	}
	const afterFold = insetRectFromFoldBands(model, rect);
	if (afterFold.w >= 3 && afterFold.h >= 1.5) {
		rect = afterFold;
	}
	rect = insetRectFromSeamAllowance(model, rect);
	if (rect.w >= 1.5 && rect.h >= 1.5) return clampFaceRectToLabel(model, rect);

	const betweenFoldsW = Math.max(
		0,
		model.widthMm - 2 * (model.foldBackMm > 0 ? model.foldBackMm : 0),
	);
	if (betweenFoldsW >= 1.5) {
		return clampFaceRectToLabel(model, {
			x: model.foldBackMm,
			y: rect.y,
			w: betweenFoldsW,
			h: Math.max(1.5, rect.h),
		});
	}

	const minW = Math.min(model.widthMm * 0.5, Math.max(2, model.widthMm - 4));
	return clampFaceRectToLabel(model, {
		x: (model.widthMm - minW) / 2,
		y: rect.y,
		w: minW,
		h: Math.max(1.5, rect.h),
	});
}

function clampFaceRectToLabel(
	model: BlankLabelPreviewModel,
	rect: PreviewRect,
): PreviewRect {
	const x = Math.max(0, Math.min(rect.x, model.widthMm));
	const y = Math.max(0, Math.min(rect.y, model.heightMm));
	const w = Math.max(0, Math.min(rect.w, model.widthMm - x));
	const h = Math.max(0, Math.min(rect.h, model.heightMm - y));
	return { x, y, w, h };
}

/** 在不超过画布上限的前提下，保证窄标示意图有足够像素宽度以便横排文案。 */
export function schematicDisplayScale(
	model: BlankLabelPreviewModel,
	maxW: number,
	maxH: number,
	opts?: { maxPxPerMm?: number; minFaceWidthPx?: number },
): number {
	const maxPxPerMm = opts?.maxPxPerMm ?? 6;
	const minFaceWidthPx = opts?.minFaceWidthPx ?? 52;
	let scale = Math.min(
		maxW / model.widthMm,
		maxH / model.heightMm,
		maxPxPerMm,
	);
	const bump = minFaceWidthPx / model.widthMm;
	if (
		bump > scale &&
		bump * model.heightMm <= maxH &&
		bump * model.widthMm <= maxW
	) {
		scale = bump;
	}
	return scale;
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
