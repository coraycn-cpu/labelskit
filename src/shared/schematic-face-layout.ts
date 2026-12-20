/**
 * 后台空白标示意图：可印区与画布 deriveEditableRegionMm 对齐，不伪造折线内标面。
 */

import type { MaterialType } from "./catalog";
import {
	deriveEditableRegionMm,
	hasPrintableEditableRegion,
} from "./canvas-editable-region";
import type { DesignItemParams } from "./design";
import { DEFAULT_SAFETY_INSET_MM } from "./item-params";
import type {
	BlankLabelPreviewModel,
	PreviewLine,
	PreviewRect,
} from "./blank-label-preview";
import {
	resolveWovenTaxonomyFromSpec,
	type TemplateSewingSpecValues,
} from "./sewing-spec";

export const SCHEMATIC_FONT_MM = {
	logoText: 2.4,
	subtitle: 1.6,
	composition: 1.4,
	careTextZh: 1.25,
	sizeLabel: 3.2,
	careIcon: 4,
} as const;

export const SCHEMATIC_FACE_INSET_MM = 0.35;

export const SCHEMATIC_NO_PRINTABLE_MSG =
	"当前成品宽、折位与缝份下可印区不足，请核对工厂规格后再预览标面。";

export interface SchematicFaceLayout {
	region: PreviewRect;
	inner: PreviewRect;
	printable: boolean;
	reason?: string;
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
	return { x, y, w: Math.max(0, w), h: Math.max(0, h) };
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

function innerContentRect(region: PreviewRect): PreviewRect {
	const p = SCHEMATIC_FACE_INSET_MM;
	return {
		x: region.x + p,
		y: region.y + p,
		w: Math.max(0, region.w - 2 * p),
		h: Math.max(0, region.h - 2 * p),
	};
}

export function resolveSchematicFaceLayout(
	materialType: MaterialType,
	spec: TemplateSewingSpecValues,
	model: BlankLabelPreviewModel,
): SchematicFaceLayout {
	const params = previewParamsForEditableRegion(materialType, spec, model);
	const editable = deriveEditableRegionMm(materialType, params);
	const fail = (region: PreviewRect): SchematicFaceLayout => ({
		region: clampFaceRectToLabel(model, region),
		inner: innerContentRect(clampFaceRectToLabel(model, region)),
		printable: false,
		reason: SCHEMATIC_NO_PRINTABLE_MSG,
	});

	if (
		!hasPrintableEditableRegion(
			editable,
			model.widthMm,
			model.heightMm,
		)
	) {
		return fail({
			x: editable.left,
			y: editable.top,
			w: editable.width,
			h: editable.height,
		});
	}

	let region: PreviewRect = {
		x: editable.left,
		y: editable.top,
		w: editable.width,
		h: editable.height,
	};
	const afterFold = insetRectFromFoldBands(model, region);
	if (afterFold.w >= 2 && afterFold.h >= 3) {
		region = afterFold;
	}
	region = insetRectFromSeamAllowance(model, region);
	if (model.fold === "center_fold") {
		const foldY =
			model.foldBackMm > 0 && model.foldBackMm < model.heightMm
				? model.foldBackMm
				: model.heightMm / 2;
		if (region.y < foldY + 0.5) {
			const cut = foldY + 0.5 - region.y;
			region = {
				...region,
				y: region.y + cut,
				h: Math.max(0, region.h - cut),
			};
		}
	}
	region = clampFaceRectToLabel(model, region);
	if (region.w < 2 || region.h < 3) {
		return fail(region);
	}

	const inner = innerContentRect(region);
	if (inner.w < 1.5 || inner.h < 2) {
		return fail(region);
	}

	return { region, inner, printable: true };
}

/** 折位虚线在可印区范围内断开，避免穿过标面文案。 */
export function splitPreviewLinesForFaceGap(
	lines: PreviewLine[],
	gap: PreviewRect,
): PreviewLine[] {
	const out: PreviewLine[] = [];
	const gx1 = gap.x;
	const gy1 = gap.y;
	const gx2 = gap.x + gap.w;
	const gy2 = gap.y + gap.h;
	for (const line of lines) {
		const vertical = Math.abs(line.x1 - line.x2) < 0.02;
		const horizontal = Math.abs(line.y1 - line.y2) < 0.02;
		if (vertical) {
			const x = line.x1;
			if (x < gx1 - 0.02 || x > gx2 + 0.02) {
				out.push(line);
				continue;
			}
			const yMin = Math.min(line.y1, line.y2);
			const yMax = Math.max(line.y1, line.y2);
			if (yMin < gy1 - 0.02) {
				out.push({ x1: x, y1: yMin, x2: x, y2: Math.min(yMax, gy1) });
			}
			if (yMax > gy2 + 0.02) {
				out.push({ x1: x, y1: Math.max(yMin, gy2), x2: x, y2: yMax });
			}
			continue;
		}
		if (horizontal) {
			const y = line.y1;
			if (y < gy1 - 0.02 || y > gy2 + 0.02) {
				out.push(line);
				continue;
			}
			const xMin = Math.min(line.x1, line.x2);
			const xMax = Math.max(line.x1, line.x2);
			if (xMin < gx1 - 0.02) {
				out.push({ x1: xMin, y1: y, x2: Math.min(xMax, gx1), y2: y });
			}
			if (xMax > gx2 + 0.02) {
				out.push({ x1: Math.max(xMin, gx2), y1: y, x2: xMax, y2: y });
			}
			continue;
		}
		out.push(line);
	}
	return out.filter((seg) => {
		const len = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
		return len > 0.15;
	});
}

/** 折线避让标面：在可印区外扩 0.5mm 后断开。 */
export function schematicFoldLineGapMm(region: PreviewRect): PreviewRect {
	const m = 0.5;
	return {
		x: Math.max(0, region.x - m),
		y: Math.max(0, region.y - m),
		w: region.w + 2 * m,
		h: region.h + 2 * m,
	};
}