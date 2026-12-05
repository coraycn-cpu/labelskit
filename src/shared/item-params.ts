import type { DesignItemParams } from "./design";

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

export interface ItemQuoteSnapshot {
	unitLabel: string;
	lineLabel: string;
	note: string;
}

export function computeCheckPlaceholder(
	params: DesignItemParams,
): ItemCheckSnapshot {
	const p = withParamDefaults(params);
	const messages: string[] = [];
	let status: ItemCheckSnapshot["status"] = "ok";

	if (p.quantity < p.moq) {
		status = "risk";
		messages.push(`数量低于 MOQ（${p.moq} pcs）`);
	}
	if (p.safetyInsetMm < 2) {
		status = status === "risk" ? "risk" : "warn";
		messages.push("安全区过小，内容可能被裁切");
	}
	if (p.finishedHeightMm < 12 || p.finishedWidthMm < 10) {
		status = "risk";
		messages.push("成品尺寸低于常见可生产下限");
	}
	if (p.sewGuideOffsetMm > p.finishedHeightMm * 0.35) {
		status = status === "risk" ? "risk" : "warn";
		messages.push("车缝边位置偏下，请确认与车缝位一致");
	}

	if (messages.length === 0) {
		messages.push("参数可进入报价预览（占位检查）");
	}

	return { status, messages };
}

export function computeQuotePlaceholder(
	params: DesignItemParams,
): ItemQuoteSnapshot {
	const unitCents = params.referencePriceCents;
	const qty = params.quantity;
	const areaFactor =
		(params.finishedWidthMm * params.finishedHeightMm) / (40 * 60);
	const adjusted = Math.round(unitCents * (0.85 + areaFactor * 0.25));
	const line = adjusted * qty;

	return {
		unitLabel: `$${(adjusted / 100).toFixed(2)}/pc`,
		lineLabel: `单项约 $${(line / 100).toFixed(2)}（${qty} pcs）`,
		note: "占位报价 · 真实引擎见 Phase 6",
	};
}

export function sewPlacementFromGuide(
	basePlacement: string,
	offsetMm: number,
): string {
	if (offsetMm <= 0.5) return basePlacement.split("·")[0]?.trim() ?? basePlacement;
	return `${basePlacement.split("·")[0]?.trim() ?? basePlacement} · 上缘偏移 ${offsetMm.toFixed(1)} mm`;
}