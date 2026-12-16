import type { DesignItemParams } from "./design";
import { computeItemProductionCheck } from "./production-check";

export const DEFAULT_FOLD_LINE_RATIO = 0.5;
export const DEFAULT_SAFETY_INSET_MM = 3;

export function withParamDefaults(
	params: DesignItemParams,
): DesignItemParams & {
	foldLineRatio: number;
	safetyInsetMm: number;
	sewGuideOffsetMm: number;
} {
	return {
		...params,
		foldLineRatio: params.foldLineRatio ?? DEFAULT_FOLD_LINE_RATIO,
		safetyInsetMm: params.safetyInsetMm ?? DEFAULT_SAFETY_INSET_MM,
		sewGuideOffsetMm: params.sewGuideOffsetMm ?? 0,
	};
}

export function recalcExpandedDimensions(
	params: Pick<
		DesignItemParams,
		"finishedWidthMm" | "finishedHeightMm" | "foldMethod" | "materialType"
	>,
): { expandedWidthMm: number; expandedHeightMm: number } {
	const finished = {
		width: params.finishedWidthMm,
		height: params.finishedHeightMm,
	};
	const foldMethod = params.foldMethod;
	const materialType = params.materialType;

	if (
		foldMethod.includes("无折") ||
		foldMethod.includes("平标") ||
		foldMethod.includes("直切")
	) {
		return { expandedWidthMm: finished.width, expandedHeightMm: finished.height };
	}
	if (foldMethod.includes("中心折") || foldMethod.includes("中折")) {
		return {
			expandedWidthMm: finished.width,
			expandedHeightMm: finished.height * 2,
		};
	}
	if (materialType === "double_end_main_label" && foldMethod.includes("对折")) {
		return {
			expandedWidthMm: finished.width,
			expandedHeightMm: finished.height * 2,
		};
	}
	if (foldMethod.includes("端折")) {
		return {
			expandedWidthMm: finished.width * 2,
			expandedHeightMm: finished.height,
		};
	}
	if (foldMethod.includes("中折") || foldMethod.includes("对折")) {
		return {
			expandedWidthMm: finished.width,
			expandedHeightMm: finished.height * 2,
		};
	}
	return {
		expandedWidthMm: Math.round(finished.width * 1.05),
		expandedHeightMm: Math.round(finished.height * 1.05),
	};
}

export const MAX_SEAM_ALLOWANCE_MM = 12;

export function clampFinishedSize(
	widthMm: number,
	heightMm: number,
	bounds: DesignItemParams["blankLabelSizeBounds"],
): { widthMm: number; heightMm: number } {
	if (!bounds) {
		return { widthMm, heightMm };
	}
	return {
		widthMm: Math.min(
			bounds.maxWidthMm,
			Math.max(bounds.minWidthMm, widthMm),
		),
		heightMm: Math.min(
			bounds.maxHeightMm,
			Math.max(bounds.minHeightMm, heightMm),
		),
	};
}

export function applyItemParamPatch(
	current: DesignItemParams,
	patch: Partial<DesignItemParams>,
): DesignItemParams {
	const merged = { ...current, ...patch };
	const expanded = recalcExpandedDimensions(merged);
	return {
		...merged,
		expandedWidthMm: expanded.expandedWidthMm,
		expandedHeightMm: expanded.expandedHeightMm,
		foldLineRatio:
			merged.foldLineRatio ?? DEFAULT_FOLD_LINE_RATIO,
		safetyInsetMm:
			merged.safetyInsetMm ?? DEFAULT_SAFETY_INSET_MM,
		sewGuideOffsetMm: merged.sewGuideOffsetMm ?? 0,
		seamAllowanceMm: Math.min(
			MAX_SEAM_ALLOWANCE_MM,
			Math.max(0, merged.seamAllowanceMm ?? 0),
		),
	};
}

export interface ItemCheckSnapshot {
	status: "ok" | "warn" | "risk";
	messages: string[];
}

export function computeCheckPlaceholder(params: DesignItemParams): ItemCheckSnapshot {
	const { status, issues } = computeItemProductionCheck(params);
	return {
		status,
		messages: issues.map((i) => i.message),
	};
}

const SEW_OFFSET_SUFFIX_RE = /\s*·\s*上缘偏移\s*[\d.]+\s*mm\s*$/u;

/** 去掉拖拽产生的「上缘偏移」后缀，保留完整车缝位枚举文案 */
export function stripSewOffsetSuffix(placement: string): string {
	return placement.replace(SEW_OFFSET_SUFFIX_RE, "").trim();
}

/**
 * 根据车缝引导线偏移回写 sewPlacement。
 * 保留完整下拉枚举值（如「侧缝 · 上边车缝」），勿截断到「侧缝」。
 */
export function sewPlacementFromGuide(
	basePlacement: string,
	offsetMm: number,
): string {
	const base = stripSewOffsetSuffix(basePlacement);
	if (offsetMm <= 0.5) return base;
	return `${base} · 上缘偏移 ${offsetMm.toFixed(1)} mm`;
}

/** 将已存储值（含偏移后缀或历史截断）对齐到下拉 options */
export function resolveSewOptionValue(
	stored: string,
	options: { value: string }[],
): string {
	const base = stripSewOffsetSuffix(stored);
	if (!base) return options[0]?.value ?? "";
	const exact = options.find((o) => o.value === base);
	if (exact) return exact.value;
	const prefix = options.find(
		(o) => o.value.startsWith(base) || base.startsWith(o.value),
	);
	if (prefix) return prefix.value;
	const head = base.split("·")[0]?.trim() ?? base;
	const byHead = options.find((o) =>
		(o.value.split("·")[0]?.trim() ?? o.value) === head,
	);
	return byHead?.value ?? base;
}