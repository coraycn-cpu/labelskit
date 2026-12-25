/**
 * 车缝针迹与车缝位辅助区几何（毫米，相对成品左上角）。
 * 单一事实来源：画板、配置器、样式详情页共用，禁止各组件用负 margin 拼虚线。
 */

import type { MaterialType } from "./catalog";
import {
	sewGuideEdgeForFix,
	type FixMethod,
	type SewGuideEdge,
	type WovenFoldMethod,
} from "./woven-taxonomy";

export type SewSide = "top" | "bottom" | "left" | "right";

export interface SewStitchSegmentMm {
	side: SewSide;
	x1: number;
	y1: number;
	x2: number;
	y2: number;
}

export interface SewSeamZoneMm {
	side: SewSide;
	x: number;
	y: number;
	width: number;
	height: number;
	depthMm: number;
	label: string;
}

export interface SewGuideGeometryMm {
	edge: SewGuideEdge;
	stitchLines: SewStitchSegmentMm[];
	seamZones: SewSeamZoneMm[];
	seamBoundaryLines: SewStitchSegmentMm[];
	effectiveSeamDepthMm: number;
	stitchInsetMm: number;
}

export interface SewGuideGeometryInput {
	widthMm: number;
	heightMm: number;
	fixMethod: FixMethod;
	foldBackMm?: number;
	seamAllowanceMm?: number;
	sewGuideOffsetMm?: number;
}

function clamp(value: number, min: number, max: number): number {
	if (max <= min) return min;
	return Math.min(max, Math.max(min, value));
}

export function resolveFixMethodForItem(
	materialType: MaterialType,
	explicitFix?: FixMethod,
): FixMethod {
	return explicitFix ?? (materialType === "double_end_main_label" ? "double_end_sew" : "top_sew");
}

/**
 * 计算严格位于成品边界内侧的车缝针迹与缝份禁印区。
 * 所有输出满足：
 * - stitchLines: 0 < x1,x2 < widthMm 且 0 < y1,y2 < heightMm
 * - seamZones:   0 <= x, 0 <= y, x + width <= widthMm, y + height <= heightMm，且对边永不重叠
 */
export function computeSewGuideGeometryMm(
	input: SewGuideGeometryInput,
): SewGuideGeometryMm {
	const edge = sewGuideEdgeForFix(input.fixMethod);
	if (edge === "none") {
		return {
			edge,
			stitchLines: [],
			seamZones: [],
			seamBoundaryLines: [],
			effectiveSeamDepthMm: 0,
			stitchInsetMm: 0,
		};
	}

	const w = Math.max(1, Number.isFinite(input.widthMm) ? input.widthMm : 1);
	const h = Math.max(1, Number.isFinite(input.heightMm) ? input.heightMm : 1);
	const rawSeam =
		Number.isFinite(input.seamAllowanceMm) && (input.seamAllowanceMm ?? 0) > 0
			? (input.seamAllowanceMm as number)
			: 0;
	const rawOffset =
		Number.isFinite(input.sewGuideOffsetMm) && (input.sewGuideOffsetMm ?? 0) > 0
			? (input.sewGuideOffsetMm as number)
			: 0;

	const activeSides: SewSide[] =
		edge === "both_ends"
			? ["left", "right"]
			: edge === "four"
				? ["top", "bottom", "left", "right"]
				: [edge];

	const baseStitchInset = clamp(Math.min(w, h) * 0.08, 1.0, 1.8);
	const zoneLabel =
		rawSeam > 0 ? `缝份 ${Number(rawSeam.toFixed(1))}mm` : "缝份";

	const insetForAxis = (axisLen: number, isOppositePair: boolean) => {
		const maxDepth = axisLen * (isOppositePair ? 0.35 : 0.4);
		let stitchInset: number;
		if (rawOffset > 0) {
			stitchInset = clamp(rawOffset, Math.min(0.8, maxDepth), maxDepth);
		} else {
			// 缝迹（落针走线）默认贴近成品边缘 1–1.8mm，不与缝份（夹缝余量区）混用
			const fallback = Math.min(baseStitchInset, maxDepth * 0.7);
			stitchInset =
				rawSeam > 0 && rawSeam < baseStitchInset
					? clamp(rawSeam, Math.min(0.8, maxDepth), maxDepth)
					: fallback;
		}
		// 严格小于半轴长，保证在极小尺寸下也位于内侧
		stitchInset = clamp(stitchInset, Math.min(0.25, axisLen * 0.2), Math.max(0.25, axisLen * 0.45));

		let zoneDepth: number;
		if (rawSeam > 0) {
			zoneDepth = clamp(rawSeam, Math.min(stitchInset, maxDepth), maxDepth);
		} else if (rawOffset > 0) {
			zoneDepth = clamp(rawOffset, Math.min(0.8, maxDepth), maxDepth);
		} else {
			zoneDepth = clamp(
				Math.max(stitchInset + 0.8, 2.2),
				Math.min(1.5, maxDepth),
				maxDepth,
			);
		}
		zoneDepth = clamp(zoneDepth, Math.min(0.3, axisLen * 0.2), maxDepth);

		return { stitchInset, zoneDepth };
	};

	const hPair = edge === "both_ends" || edge === "four";
	const vPair = edge === "four";
	const xMetrics = insetForAxis(w, hPair);
	const yMetrics = insetForAxis(h, vPair);

	const endMarginX = Math.min(clamp(Math.min(w, h) * 0.08, 0.8, 2.0), w * 0.22);
	const endMarginY = Math.min(clamp(Math.min(w, h) * 0.08, 0.8, 2.0), h * 0.22);

	const stitchLines: SewStitchSegmentMm[] = [];
	const seamZones: SewSeamZoneMm[] = [];
	const seamBoundaryLines: SewStitchSegmentMm[] = [];

	for (const side of activeSides) {
		if (side === "top") {
			const xStart = edge === "four" ? xMetrics.stitchInset : endMarginX;
			const xEnd = edge === "four" ? w - xMetrics.stitchInset : w - endMarginX;
			const y = yMetrics.stitchInset;
			stitchLines.push({ side, x1: xStart, y1: y, x2: xEnd, y2: y });
			seamZones.push({
				side,
				x: 0,
				y: 0,
				width: w,
				height: yMetrics.zoneDepth,
				depthMm: yMetrics.zoneDepth,
				label: zoneLabel,
			});
			seamBoundaryLines.push({
				side,
				x1: 0,
				y1: yMetrics.zoneDepth,
				x2: w,
				y2: yMetrics.zoneDepth,
			});
		} else if (side === "bottom") {
			const xStart = edge === "four" ? xMetrics.stitchInset : endMarginX;
			const xEnd = edge === "four" ? w - xMetrics.stitchInset : w - endMarginX;
			const y = h - yMetrics.stitchInset;
			stitchLines.push({ side, x1: xStart, y1: y, x2: xEnd, y2: y });
			seamZones.push({
				side,
				x: 0,
				y: h - yMetrics.zoneDepth,
				width: w,
				height: yMetrics.zoneDepth,
				depthMm: yMetrics.zoneDepth,
				label: zoneLabel,
			});
			seamBoundaryLines.push({
				side,
				x1: 0,
				y1: h - yMetrics.zoneDepth,
				x2: w,
				y2: h - yMetrics.zoneDepth,
			});
		} else if (side === "left") {
			const yStart = edge === "four" ? yMetrics.stitchInset : endMarginY;
			const yEnd = edge === "four" ? h - yMetrics.stitchInset : h - endMarginY;
			const x = xMetrics.stitchInset;
			stitchLines.push({ side, x1: x, y1: yStart, x2: x, y2: yEnd });
			seamZones.push({
				side,
				x: 0,
				y: 0,
				width: xMetrics.zoneDepth,
				height: h,
				depthMm: xMetrics.zoneDepth,
				label: zoneLabel,
			});
			seamBoundaryLines.push({
				side,
				x1: xMetrics.zoneDepth,
				y1: 0,
				x2: xMetrics.zoneDepth,
				y2: h,
			});
		} else if (side === "right") {
			const yStart = edge === "four" ? yMetrics.stitchInset : endMarginY;
			const yEnd = edge === "four" ? h - yMetrics.stitchInset : h - endMarginY;
			const x = w - xMetrics.stitchInset;
			stitchLines.push({ side, x1: x, y1: yStart, x2: x, y2: yEnd });
			seamZones.push({
				side,
				x: w - xMetrics.zoneDepth,
				y: 0,
				width: xMetrics.zoneDepth,
				height: h,
				depthMm: xMetrics.zoneDepth,
				label: zoneLabel,
			});
			seamBoundaryLines.push({
				side,
				x1: w - xMetrics.zoneDepth,
				y1: 0,
				x2: w - xMetrics.zoneDepth,
				y2: h,
			});
		}
	}

	const primarySide = activeSides[0];
	const effectiveSeamDepthMm =
		primarySide === "left" || primarySide === "right"
			? xMetrics.zoneDepth
			: yMetrics.zoneDepth;
	const stitchInsetMm =
		primarySide === "left" || primarySide === "right"
			? xMetrics.stitchInset
			: yMetrics.stitchInset;

	return {
		edge,
		stitchLines,
		seamZones,
		seamBoundaryLines,
		effectiveSeamDepthMm,
		stitchInsetMm,
	};
}

export type FoldLineKind =
	| "end_left"
	| "end_right"
	| "fold_edge"
	| "center_crease";

export interface FoldGuideLineMm {
	kind: FoldLineKind;
	x1: number;
	y1: number;
	x2: number;
	y2: number;
}

export interface FoldGuideGeometryMm {
	foldMethod: WovenFoldMethod;
	lines: FoldGuideLineMm[];
	endFoldBackMm: number;
	foldedEdgeSide: SewSide | null;
	label: string;
}

export interface FoldGuideGeometryInput {
	widthMm: number;
	heightMm: number;
	foldMethod: WovenFoldMethod;
	fixMethod: FixMethod;
	foldBackMm?: number;
	expanded?: boolean;
}

export function resolveFoldMethodForItem(
	materialType: MaterialType,
	explicitFold?: WovenFoldMethod,
	foldMethodText?: string,
): WovenFoldMethod {
	if (explicitFold) return explicitFold;
	const text = (foldMethodText ?? "").trim();
	if (text) {
		if (text.includes("直切") || text.includes("平标") || text.includes("无折")) {
			return "straight_cut";
		}
		if (text.includes("曼哈顿")) return "manhattan_fold";
		if (text.includes("M折") || text.includes("m折")) return "m_fold";
		if (text.includes("环折")) return "loop_fold";
		if (text.includes("中心折") || text.includes("中折") || text.includes("对折")) {
			return "center_fold";
		}
		if (text.includes("端折")) return "end_fold";
	}
	switch (materialType) {
		case "double_end_main_label":
			return "end_fold";
		case "single_end_size_label":
			return "straight_cut";
		case "single_end_care_label":
		case "single_end_main_label":
			return "center_fold";
	}
}

/**
 * 计算严格位于成品（或展开）边界内的折位示意线。
 * - straight_cut: 无折位线、无折位标签（忽略历史遗留 foldBackMm）
 * - end_fold / manhattan_fold / m_fold: 左右端折竖线（m_fold 加中折线）+ `折位 Xmm`
 * - center_fold / loop_fold: 展开态画中线；成品态画与车缝边相对的对折边，避免横穿洗标文字
 */
export function computeFoldGuideGeometryMm(
	input: FoldGuideGeometryInput,
): FoldGuideGeometryMm {
	const w = Math.max(1, Number.isFinite(input.widthMm) ? input.widthMm : 1);
	const h = Math.max(1, Number.isFinite(input.heightMm) ? input.heightMm : 1);
	const { foldMethod } = input;

	if (foldMethod === "straight_cut") {
		return {
			foldMethod,
			lines: [],
			endFoldBackMm: 0,
			foldedEdgeSide: null,
			label: "",
		};
	}

	const edgePadX = Math.min(0.25, w * 0.02);
	const edgePadY = Math.min(0.25, h * 0.02);

	if (
		foldMethod === "end_fold" ||
		foldMethod === "manhattan_fold" ||
		foldMethod === "m_fold"
	) {
		const rawFold =
			Number.isFinite(input.foldBackMm) && (input.foldBackMm ?? 0) > 0
				? (input.foldBackMm as number)
				: Math.min(w * 0.16, 6);
		const back = clamp(rawFold, Math.min(1.5, w * 0.2), w * 0.35);
		const lines: FoldGuideLineMm[] = [
			{ kind: "end_left", x1: back, y1: edgePadY, x2: back, y2: h - edgePadY },
			{ kind: "end_right", x1: w - back, y1: edgePadY, x2: w - back, y2: h - edgePadY },
		];
		if (foldMethod === "m_fold") {
			lines.push({
				kind: "center_crease",
				x1: w / 2,
				y1: edgePadY,
				x2: w / 2,
				y2: h - edgePadY,
			});
		}
		return {
			foldMethod,
			lines,
			endFoldBackMm: back,
			foldedEdgeSide: null,
			label: `折位 ${Number(back.toFixed(1))}mm`,
		};
	}

	// center_fold | loop_fold
	if (input.expanded) {
		return {
			foldMethod,
			lines: [{ kind: "center_crease", x1: edgePadX, y1: h / 2, x2: w - edgePadX, y2: h / 2 }],
			endFoldBackMm: 0,
			foldedEdgeSide: null,
			label: foldMethod === "loop_fold" ? "环折中线" : "中心折线",
		};
	}

	const edge = sewGuideEdgeForFix(input.fixMethod);
	const insetY = Math.min(0.25, h * 0.02);
	const insetX = Math.min(0.25, w * 0.02);
	const expandedH = Number((h * 2).toFixed(1));
	const expandedW = Number((w * 2).toFixed(1));

	if (edge === "top") {
		return {
			foldMethod,
			lines: [{ kind: "fold_edge", x1: edgePadX, y1: h - insetY, x2: w - edgePadX, y2: h - insetY }],
			endFoldBackMm: 0,
			foldedEdgeSide: "bottom",
			label:
				foldMethod === "loop_fold"
					? `底边环折（展开高 ${expandedH}mm）`
					: `底边对折（展开高 ${expandedH}mm）`,
		};
	}
	if (edge === "bottom") {
		return {
			foldMethod,
			lines: [{ kind: "fold_edge", x1: edgePadX, y1: insetY, x2: w - edgePadX, y2: insetY }],
			endFoldBackMm: 0,
			foldedEdgeSide: "top",
			label:
				foldMethod === "loop_fold"
					? `顶边环折（展开高 ${expandedH}mm）`
					: `顶边对折（展开高 ${expandedH}mm）`,
		};
	}
	if (edge === "left") {
		return {
			foldMethod,
			lines: [{ kind: "fold_edge", x1: w - insetX, y1: edgePadY, x2: w - insetX, y2: h - edgePadY }],
			endFoldBackMm: 0,
			foldedEdgeSide: "right",
			label:
				foldMethod === "loop_fold"
					? `右边环折（展开宽 ${expandedW}mm）`
					: `右边对折（展开宽 ${expandedW}mm）`,
		};
	}
	if (edge === "right") {
		return {
			foldMethod,
			lines: [{ kind: "fold_edge", x1: insetX, y1: edgePadY, x2: insetX, y2: h - edgePadY }],
			endFoldBackMm: 0,
			foldedEdgeSide: "left",
			label:
				foldMethod === "loop_fold"
					? `左边环折（展开宽 ${expandedW}mm）`
					: `左边对折（展开宽 ${expandedW}mm）`,
		};
	}

	return {
		foldMethod,
		lines: [{ kind: "center_crease", x1: edgePadX, y1: h / 2, x2: w - edgePadX, y2: h / 2 }],
		endFoldBackMm: 0,
		foldedEdgeSide: null,
		label: foldMethod === "loop_fold" ? "环折线" : "中心折线",
	};
}

