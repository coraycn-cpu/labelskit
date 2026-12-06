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

	if (foldMethod.includes("无折") || foldMethod.includes("平标")) {
		return { expandedWidthMm: finished.width, expandedHeightMm: finished.height };
	}
	if (materialType === "main_label" && foldMethod.includes("对折")) {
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

export function sewPlacementFromGuide(
	basePlacement: string,
	offsetMm: number,
): string {
	if (offsetMm <= 0.5) return basePlacement.split("·")[0]?.trim() ?? basePlacement;
	return `${basePlacement.split("·")[0]?.trim() ?? basePlacement} · 上缘偏移 ${offsetMm.toFixed(1)} mm`;
}