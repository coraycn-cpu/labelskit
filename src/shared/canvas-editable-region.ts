/**
 * 客户画板可编辑区（毫米，相对成品左上角）。
 * 后台暂无独立 editableRegion 字段时，由成品尺寸 + 安全区 + 折/缝分段推算。
 */

import type { MaterialType } from "./catalog";
import { isSizeLabelType } from "./catalog";
import type { DesignItemParams, EditableRegionMm } from "./design";
import { withParamDefaults } from "./item-params";
import { sewGuideEdgeForFix } from "./woven-taxonomy";

/** 用于 internal 文档与调试 */
export type EditableRegionSource =
	| "explicit_template"
	| "finished_inset_fold_sew";

export interface EditableRegionResult extends EditableRegionMm {
	source: EditableRegionSource;
}

export function hasPrintableEditableRegion(
	region: EditableRegionMm,
	width: number,
	height: number,
): boolean {
	return [region.left, region.top, region.width, region.height, width, height].every(Number.isFinite) &&
		region.width > 0 && region.height > 0 && width > 0 && height > 0 &&
		Math.max(0, region.left) < Math.min(width, region.left + region.width) &&
		Math.max(0, region.top) < Math.min(height, region.top + region.height);
}

/**
 * 从空白标锁定的 params 推算可编辑矩形。
 * 显式字段 `editableRegionMm`（未来后台）优先；否则 safetyInset + foldBack + 车缝引导 + 码标 pip。
 */
export function deriveEditableRegionMm(
	materialType: MaterialType,
	params: DesignItemParams,
): EditableRegionResult {
	const explicit = params.editableRegionMm;
	if (
		explicit &&
		Number.isFinite(explicit.left) &&
		Number.isFinite(explicit.top) &&
		Number.isFinite(explicit.width) &&
		Number.isFinite(explicit.height) &&
		explicit.width > 0 &&
		explicit.height > 0
	) {
		return { ...explicit, source: "explicit_template" };
	}

	const p = withParamDefaults(params);
	const w = p.finishedWidthMm;
	const h = p.finishedHeightMm;

	let insetL = p.safetyInsetMm;
	let insetT = p.safetyInsetMm;
	let insetR = p.safetyInsetMm;
	let insetB = p.safetyInsetMm;

	if (
		materialType === "double_end_main_label" &&
		(p.foldBackMm ?? 0) > 0
	) {
		const fb = p.foldBackMm ?? 0;
		insetL = Math.max(insetL, fb);
		insetR = Math.max(insetR, fb);
	}

	if (p.sewGuideOffsetMm > 0.5) {
		const edge = sewGuideEdgeForFix(
			p.wovenTaxonomy?.fixMethod ??
				(materialType === "double_end_main_label" ? "double_end_sew" : "top_sew"),
		);
		const sewInset = p.sewGuideOffsetMm + 1;
		if (edge === "bottom") insetB = Math.max(insetB, sewInset);
		else if (edge === "left") insetL = Math.max(insetL, sewInset);
		else if (edge === "right") insetR = Math.max(insetR, sewInset);
		else if (edge === "both_ends") {
			insetL = Math.max(insetL, sewInset);
			insetR = Math.max(insetR, sewInset);
		} else if (edge === "four") {
			insetT = Math.max(insetT, sewInset);
			insetB = Math.max(insetB, sewInset);
			insetL = Math.max(insetL, sewInset);
			insetR = Math.max(insetR, sewInset);
		} else if (edge === "top") {
			insetT = Math.max(insetT, sewInset);
		}
	}

	if (isSizeLabelType(materialType) && (p.sizePipMm ?? 0) > 0) {
		insetB = Math.max(insetB, p.sizePipMm ?? 0);
	}

	const width = Math.max(0, w - insetL - insetR);
	const height = Math.max(0, h - insetT - insetB);

	return {
		left: insetL,
		top: insetT,
		width,
		height,
		source: "finished_inset_fold_sew",
	};
}

export { editableRegionSizeHint } from "./canvas-element-layout";