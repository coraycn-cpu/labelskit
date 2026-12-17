/**
 * 可编辑区内自由排版元素（毫米，相对可编辑区左上角）。
 */

import type { MaterialType } from "./catalog";
import type { CanvasContentPolicy } from "./customer-canvas-policy";
import type { ItemContent } from "./item-content";

export type CanvasElementKey =
	| "logoImage"
	| "logoText"
	| "brandName"
	| "composition"
	| "sizeLabel"
	| "careSymbols";

/** 右侧元素列表面板 / 图层面板显示名 */
export const CANVAS_ELEMENT_LABELS: Record<CanvasElementKey, string> = {
	logoImage: "Logo 图",
	logoText: "文字",
	brandName: "品牌名",
	composition: "成分",
	sizeLabel: "尺码",
	careSymbols: "洗涤符号",
};

export interface CanvasElementVisibilityContext {
	policy: CanvasContentPolicy;
	hasLogoImage: boolean;
	logoImageRequired: boolean;
}

export interface CanvasElementRect {
	xMm: number;
	yMm: number;
	widthMm: number;
	heightMm: number;
	zIndex: number;
}

export type CanvasElementsMap = Partial<
	Record<CanvasElementKey, CanvasElementRect>
>;

const MIN_W = 2;
const MIN_H = 1.5;

export function clampElementRect(
	rect: CanvasElementRect,
	regionW: number,
	regionH: number,
): CanvasElementRect {
	const widthMm = Math.max(
		MIN_W,
		Math.min(rect.widthMm, regionW),
	);
	const heightMm = Math.max(
		MIN_H,
		Math.min(rect.heightMm, regionH),
	);
	let xMm = rect.xMm;
	let yMm = rect.yMm;
	xMm = Math.max(0, Math.min(xMm, regionW - widthMm));
	yMm = Math.max(0, Math.min(yMm, regionH - heightMm));
	return {
		...rect,
		xMm: Math.round(xMm * 10) / 10,
		yMm: Math.round(yMm * 10) / 10,
		widthMm: Math.round(widthMm * 10) / 10,
		heightMm: Math.round(heightMm * 10) / 10,
		zIndex: rect.zIndex,
	};
}

function centerX(regionW: number, widthMm: number): number {
	return Math.max(0, (regionW - widthMm) / 2);
}

/** 无客户存盘布局时的标种默认槽位（相对可编辑区）。 */
export function defaultCanvasElements(
	materialType: MaterialType,
	regionW: number,
	regionH: number,
	policy: CanvasContentPolicy,
	opts: { hasLogoImage: boolean; logoRequired?: boolean },
): CanvasElementsMap {
	const pad = Math.min(0.8, regionW * 0.04, regionH * 0.08);
	const map: CanvasElementsMap = {};
	let z = 1;

	if (materialType === "single_end_care_label") {
		const bandH = regionH / 3;
		if (policy.composition) {
			map.composition = {
				xMm: pad,
				yMm: bandH + pad * 0.5,
				widthMm: regionW - pad * 2,
				heightMm: bandH - pad,
				zIndex: z++,
			};
		}
		if (policy.careSymbols || policy.sizeLabel) {
			map.careSymbols = {
				xMm: pad,
				yMm: bandH * 2 + pad * 0.3,
				widthMm: regionW - pad * 2,
				heightMm: bandH - pad * 0.5,
				zIndex: z++,
			};
		}
		return map;
	}

	if (materialType === "single_end_size_label" && policy.sizeLabel) {
		map.sizeLabel = {
			xMm: pad,
			yMm: pad,
			widthMm: regionW - pad * 2,
			heightMm: regionH - pad * 2,
			zIndex: z++,
		};
		return map;
	}

	const logoH = regionH * (opts.hasLogoImage ? 0.58 : 0.45);
	const textH = Math.max(MIN_H, regionH - logoH - pad * 2);

	if (policy.logoImage && (opts.hasLogoImage || opts.logoRequired)) {
		const w = regionW - pad * 2;
		map.logoImage = {
			xMm: pad,
			yMm: pad,
			widthMm: w,
			heightMm: logoH,
			zIndex: z++,
		};
	}
	if (policy.logoText) {
		const w = regionW - pad * 2;
		map.logoText = {
			xMm: centerX(regionW, w),
			yMm: opts.hasLogoImage ? pad + logoH + pad * 0.3 : pad,
			widthMm: w,
			heightMm: opts.hasLogoImage ? textH : regionH - pad * 2,
			zIndex: z++,
		};
	}
	if (policy.brandName) {
		const w = regionW - pad * 2;
		map.brandName = {
			xMm: pad,
			yMm: regionH * 0.35,
			widthMm: w,
			heightMm: regionH * 0.25,
			zIndex: z++,
		};
	}
	return map;
}

export function resolveCanvasElements(
	content: ItemContent,
	materialType: MaterialType,
	regionW: number,
	regionH: number,
	policy: CanvasContentPolicy,
	hasLogoImage: boolean,
	logoRequired = false,
): Record<CanvasElementKey, CanvasElementRect> {
	const defaults = defaultCanvasElements(
		materialType,
		regionW,
		regionH,
		policy,
		{ hasLogoImage, logoRequired },
	);
	const stored = content.canvasElements ?? {};
	const keys = new Set<CanvasElementKey>([
		...Object.keys(defaults),
		...Object.keys(stored),
	] as CanvasElementKey[]);

	const out: Partial<Record<CanvasElementKey, CanvasElementRect>> = {};
	for (const key of keys) {
		const base = stored[key] ?? defaults[key];
		if (!base) continue;
		out[key] = clampElementRect(base, regionW, regionH);
	}
	return out as Record<CanvasElementKey, CanvasElementRect>;
}

export function mergeCanvasElementPatch(
	current: CanvasElementsMap | undefined,
	patch: CanvasElementsMap,
): CanvasElementsMap {
	return { ...current, ...patch };
}

/** 与画板 EditableRegionContent 一致：仅列出当前标种会绘制的元素。 */
export function canvasElementIsVisible(
	key: CanvasElementKey,
	ctx: CanvasElementVisibilityContext,
): boolean {
	switch (key) {
		case "logoImage":
			if (!ctx.policy.logoImage) return false;
			return ctx.hasLogoImage || ctx.logoImageRequired;
		case "logoText":
			return ctx.policy.logoText !== false;
		case "brandName":
			return Boolean(ctx.policy.brandName);
		case "composition":
			return Boolean(ctx.policy.composition);
		case "sizeLabel":
			return Boolean(ctx.policy.sizeLabel);
		case "careSymbols":
			return Boolean(ctx.policy.careSymbols);
		default:
			return false;
	}
}

/** 按 zIndex 降序（列表顶部 = 上层 / 前景）。 */
export function sortCanvasElementKeysFrontFirst(
	keys: CanvasElementKey[],
	elements: Record<CanvasElementKey, CanvasElementRect>,
): CanvasElementKey[] {
	return [...keys].sort(
		(a, b) => (elements[b]?.zIndex ?? 0) - (elements[a]?.zIndex ?? 0),
	);
}

export function listPresentCanvasElementKeys(
	content: ItemContent,
	materialType: MaterialType,
	regionW: number,
	regionH: number,
	ctx: CanvasElementVisibilityContext,
	hasLogoImage: boolean,
	logoRequired = false,
): CanvasElementKey[] {
	const elements = resolveCanvasElements(
		content,
		materialType,
		regionW,
		regionH,
		ctx.policy,
		hasLogoImage,
		logoRequired,
	);
	const keys = (Object.keys(elements) as CanvasElementKey[]).filter((key) =>
		canvasElementIsVisible(key, ctx),
	);
	return sortCanvasElementKeysFrontFirst(keys, elements);
}

export function bumpZIndex(
	elements: CanvasElementsMap,
	key: CanvasElementKey,
	direction: "forward" | "back",
): CanvasElementsMap {
	const rects = Object.entries(elements).filter(
		(entry): entry is [CanvasElementKey, CanvasElementRect] =>
			entry[1] != null,
	);
	if (!rects.length) return elements;
	const target = elements[key];
	if (!target) return elements;
	const sorted = [...rects].sort((a, b) => a[1].zIndex - b[1].zIndex);
	const idx = sorted.findIndex(([k]) => k === key);
	if (idx < 0) return elements;
	const swapIdx =
		direction === "forward" ? idx + 1 : idx - 1;
	if (swapIdx < 0 || swapIdx >= sorted.length) return elements;
	const next = { ...elements };
	const otherKey = sorted[swapIdx][0];
	const otherZ = sorted[swapIdx][1].zIndex;
	next[key] = { ...target, zIndex: otherZ };
	next[otherKey] = { ...sorted[swapIdx][1], zIndex: target.zIndex };
	return next;
}

/** 规格面板 / UI 用的简短说明 */
export function editableRegionSizeHint(): string {
	return "可编辑区：在成品矩形内按安全边距内缩，并避开两端折回区、顶侧车缝引导与码标 Size Pip；后台日后可写入显式 editableRegionMm。";
}