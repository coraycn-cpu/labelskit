/**
 * 车缝针迹与车缝位辅助区几何（毫米，相对成品左上角）。
 * 单一事实来源：画板、配置器、样式详情页共用，禁止各组件用负 margin 拼虚线。
 */

import type { MaterialType } from "./catalog";
import { sewGuideEdgeForFix, type FixMethod, type SewGuideEdge } from "./woven-taxonomy";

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
	const singleEdgeMode =
		edge === "top" || edge === "bottom" || edge === "left" || edge === "right";
	const zoneLabel =
		rawSeam > 0 ? `车缝位 ${Number(rawSeam.toFixed(1))}mm` : "车缝位";

	const insetForAxis = (axisLen: number, isOppositePair: boolean) => {
		const maxDepth = axisLen * (isOppositePair ? 0.35 : 0.4);
		let stitchInset: number;
		if (rawOffset > 0) {
			stitchInset = clamp(rawOffset, Math.min(0.8, maxDepth), maxDepth);
		} else if (singleEdgeMode && rawSeam > 0) {
			stitchInset = clamp(rawSeam, Math.min(1.0, maxDepth), maxDepth);
		} else {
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
