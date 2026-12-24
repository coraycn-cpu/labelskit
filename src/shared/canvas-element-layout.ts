/**
 * 可编辑区内自由排版元素（毫米，相对可编辑区左上角）。
 */

import type { MaterialType } from "./catalog";
import { findPresetIconDefinition } from "./canvas-preset-icons";
import type { CanvasContentPolicy } from "./customer-canvas-policy";
import type { ItemContent } from "./item-content";
import { removeParamImage } from "./param-images";
import { CANVAS_PX_PER_MM } from "./canvas-ui";

/** 客户上传图片槽（除首个必传 logo 参数外） */
export const MAX_EXTRA_ICON_SLOTS = 8;
export const MAX_TEXT_SLOTS = 12;
export const MAX_PRESET_ICON_SLOTS = 20;

const EXTRA_ICON_ELEMENT_PREFIX = "extraIcon:" as const;
const TEXT_ELEMENT_PREFIX = "text:" as const;
const PRESET_ICON_ELEMENT_PREFIX = "presetIcon:" as const;

export type CoreCanvasElementKey =
	| "logoImage"
	| "logoText"
	| "brandName"
	| "composition"
	| "careTextZh"
	| "sizeLabel"
	| "careSymbols";

export type CanvasElementKey =
	| CoreCanvasElementKey
	| `extraIcon:${string}`
	| `text:${string}`
	| `presetIcon:${string}`;

export type CanvasElementPanelKind = "text" | "image" | "presetIcon";

/** 右侧元素列表面板 / 图层面板显示名（固定槽位） */
export const CANVAS_ELEMENT_LABELS: Record<CoreCanvasElementKey, string> = {
	logoImage: "图片",
	logoText: "文字",
	brandName: "品牌名",
	composition: "成分",
	careTextZh: "中文护理",
	sizeLabel: "尺码",
	careSymbols: "洗涤符号组",
};

/** 洗标固定文字槽：「添加文字」按此顺序恢复已删项 */
export const CARE_LABEL_TEXT_CORE_RESTORE_ORDER: readonly CoreCanvasElementKey[] =
	["sizeLabel", "composition", "careTextZh"];

export const CARE_LABEL_DELETABLE_CORE_KEYS: readonly CoreCanvasElementKey[] = [
	"careSymbols",
	"careTextZh",
	"composition",
	"sizeLabel",
];

export function isExtraIconElementKey(
	key: string,
): key is `extraIcon:${string}` {
	return key.startsWith(EXTRA_ICON_ELEMENT_PREFIX);
}

export function extraIconSlotIdFromElementKey(
	key: `extraIcon:${string}`,
): string {
	return key.slice(EXTRA_ICON_ELEMENT_PREFIX.length);
}

export function extraIconElementKey(slotId: string): `extraIcon:${string}` {
	return `${EXTRA_ICON_ELEMENT_PREFIX}${slotId}`;
}

export function extraIconParamKey(slotId: string): string {
	return `extraIcon_${slotId}`;
}

export function isExtraIconParamKey(paramKey: string): boolean {
	return paramKey.startsWith("extraIcon_");
}

export function isTextSlotElementKey(
	key: string,
): key is `text:${string}` {
	return key.startsWith(TEXT_ELEMENT_PREFIX);
}

export function textSlotIdFromElementKey(key: `text:${string}`): string {
	return key.slice(TEXT_ELEMENT_PREFIX.length);
}

export function textSlotElementKey(slotId: string): `text:${string}` {
	return `${TEXT_ELEMENT_PREFIX}${slotId}`;
}

export function isPresetIconElementKey(
	key: string,
): key is `presetIcon:${string}` {
	return key.startsWith(PRESET_ICON_ELEMENT_PREFIX);
}

export function presetIconSlotIdFromElementKey(
	key: `presetIcon:${string}`,
): string {
	return key.slice(PRESET_ICON_ELEMENT_PREFIX.length);
}

export function presetIconElementKey(
	slotId: string,
): `presetIcon:${string}` {
	return `${PRESET_ICON_ELEMENT_PREFIX}${slotId}`;
}

export function canvasElementPanelKind(
	key: CanvasElementKey,
): CanvasElementPanelKind {
	if (key === "logoImage" || isExtraIconElementKey(key)) return "image";
	if (isPresetIconElementKey(key) || key === "careSymbols") {
		return "presetIcon";
	}
	if (
		isTextSlotElementKey(key) ||
		key === "logoText" ||
		key === "brandName" ||
		key === "composition" ||
		key === "careTextZh" ||
		key === "sizeLabel"
	) {
		return "text";
	}
	return "text";
}

export function labelForCanvasElementKey(
	key: CanvasElementKey,
	ordinalInKind?: number,
): string {
	if (isExtraIconElementKey(key)) {
		return ordinalInKind != null
			? `图片 ${ordinalInKind + 1}`
			: "图片";
	}
	if (isTextSlotElementKey(key)) {
		return ordinalInKind != null
			? `文字 ${ordinalInKind + 1}`
			: "文字";
	}
	if (isPresetIconElementKey(key)) {
		return ordinalInKind != null
			? `预设 ${ordinalInKind + 1}`
			: "预设图标";
	}
	if (key === "logoImage") {
		return ordinalInKind != null
			? `图片 ${ordinalInKind + 1}`
			: "图片";
	}
	return CANVAS_ELEMENT_LABELS[key as CoreCanvasElementKey];
}

export function formatCanvasElementPosition(rect: CanvasElementRect): string {
	return `左 ${rect.xMm} · 上 ${rect.yMm} mm`;
}

/** 同种类元素内的序号（用于「文字 2」「图片 3」）。 */
export function ordinalWithinPanelKind(
	layerKeys: CanvasElementKey[],
	key: CanvasElementKey,
): number | undefined {
	const kind = canvasElementPanelKind(key);
	let n = 0;
	for (const k of layerKeys) {
		if (canvasElementPanelKind(k) !== kind) continue;
		if (k === key) return n;
		n += 1;
	}
	return undefined;
}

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
	fitText?: true;
}

export function freeTextSlotFontSizeMm(rect: CanvasElementRect, value: string): number {
	const base = 16 / CANVAS_PX_PER_MM;
	if (rect.fitText !== true) return base;
	const units = [...value.trim()].reduce((sum, char) =>
		sum + (/\s/u.test(char) ? 0.35 : /^[a-z\d]$/iu.test(char) ? 0.7 : 1), 0);
	return Math.min(base, rect.heightMm * 0.8, (rect.widthMm * 0.9) / Math.max(1, units));
}

export type CanvasElementsMap = Partial<
	Record<string, CanvasElementRect>
>;

const MIN_W = 2;
const MIN_H = 1.5;
const PRESET_MIN_W = 1.4;
const PRESET_MIN_H = 1.4;

/** 仅规范尺寸与取整；不强制压在可编辑区内，便于小图标贴边与部分出界排版。 */
export function clampElementRect(
	rect: CanvasElementRect,
	regionW: number,
	regionH: number,
	opts?: { presetGlyph?: boolean },
): CanvasElementRect {
	const minW = opts?.presetGlyph ? PRESET_MIN_W : MIN_W;
	const minH = opts?.presetGlyph ? PRESET_MIN_H : MIN_H;
	const widthMm = Math.max(
		minW,
		Math.min(rect.widthMm, regionW * 2),
	);
	const heightMm = Math.max(
		minH,
		Math.min(rect.heightMm, regionH * 2),
	);
	return {
		...rect,
		xMm: Math.round(rect.xMm * 10) / 10,
		yMm: Math.round(rect.yMm * 10) / 10,
		widthMm: Math.round(widthMm * 10) / 10,
		heightMm: Math.round(heightMm * 10) / 10,
		zIndex: rect.zIndex,
	};
}

export function elementRectOutsideEditableRegion(
	rect: CanvasElementRect,
	regionW: number,
	regionH: number,
	epsilonMm = 0.05,
): boolean {
	return (
		rect.xMm < -epsilonMm ||
		rect.yMm < -epsilonMm ||
		rect.xMm + rect.widthMm > regionW + epsilonMm ||
		rect.yMm + rect.heightMm > regionH + epsilonMm
	);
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
	opts: { hasLogoImage: boolean; logoRequired?: boolean; logoTextDismissed?: boolean },
): CanvasElementsMap {
	const pad = Math.min(0.8, regionW * 0.04, regionH * 0.08);
	const map: CanvasElementsMap = {};
	let z = 1;

	if (materialType === "single_end_care_label") {
		const bandH = regionH / 4;
		if (policy.sizeLabel) {
			map.sizeLabel = {
				xMm: pad,
				yMm: pad * 0.5,
				widthMm: regionW - pad * 2,
				heightMm: bandH - pad * 0.5,
				zIndex: z++,
			};
		}
		if (policy.composition) {
			map.composition = {
				xMm: pad,
				yMm: bandH + pad * 0.3,
				widthMm: regionW - pad * 2,
				heightMm: bandH - pad * 0.4,
				zIndex: z++,
			};
		}
		if (policy.careTextZh) {
			map.careTextZh = {
				xMm: pad,
				yMm: bandH * 2 + pad * 0.2,
				widthMm: regionW - pad * 2,
				heightMm: bandH - pad * 0.3,
				zIndex: z++,
			};
		}
		if (policy.careSymbols) {
			map.careSymbols = {
				xMm: pad,
				yMm: bandH * 3 + pad * 0.2,
				widthMm: regionW - pad * 2,
				heightMm: bandH - pad,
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

	const logoH = opts.logoTextDismissed
		? Math.max(MIN_H, regionH - pad * 2)
		: regionH * (opts.hasLogoImage ? 0.58 : 0.45);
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

function defaultExtraIconRect(
	regionW: number,
	_regionH: number,
	index: number,
	zIndex: number,
): CanvasElementRect {
	const size = Math.min(10, Math.max(6, regionW * 0.2));
	const pad = 0.6;
	const col = index % 4;
	const row = Math.floor(index / 4);
	return {
		xMm: pad + col * (size + pad),
		yMm: pad + row * (size + pad),
		widthMm: size,
		heightMm: size,
		zIndex,
	};
}

export function defaultPresetIconRect(
	regionW: number,
	_regionH: number,
	index: number,
	zIndex: number,
	presetIconId?: string,
): CanvasElementRect {
	const def = presetIconId
		? findPresetIconDefinition(presetIconId)
		: undefined;
	let widthMm = 3.2;
	let heightMm = 3.2;
	if (def?.category === "line") {
		if (def.id === "line_vertical") {
			widthMm = 1.2;
			heightMm = Math.min(12, Math.max(4, _regionH * 0.25));
		} else {
			widthMm = Math.min(14, Math.max(6, regionW * 0.35));
			heightMm = 1.4;
		}
	} else if (def?.category === "care") {
		widthMm = 5;
		heightMm = 5;
	}
	const pad = 0.3;
	const col = index % 4;
	const row = Math.floor(index / 4);
	return {
		xMm: pad + col * (widthMm + pad),
		yMm: pad + row * (heightMm + pad),
		widthMm,
		heightMm,
		zIndex,
	};
}

function collectExtraIconSlotIds(content: ItemContent): string[] {
	const stored = content.canvasElements ?? {};
	const fromSlots = content.extraIconSlotIds ?? [];
	const fromKeys = Object.keys(stored)
		.filter(isExtraIconElementKey)
		.map((k) => extraIconSlotIdFromElementKey(k));
	return [...new Set([...fromSlots, ...fromKeys])];
}

function collectTextSlotIds(content: ItemContent): string[] {
	const stored = content.canvasElements ?? {};
	const fromSlots = content.textSlotIds ?? [];
	const fromKeys = Object.keys(stored)
		.filter(isTextSlotElementKey)
		.map((k) => textSlotIdFromElementKey(k));
	return [...new Set([...fromSlots, ...fromKeys])];
}

export function collectPresetIconSlotIds(content: ItemContent): string[] {
	const bySlot = content.presetIconBySlot ?? {};
	const fromSlots = (content.presetIconSlotIds ?? []).filter(
		(id) => bySlot[id] != null,
	);
	const stored = content.canvasElements ?? {};
	const fromKeys = Object.keys(stored)
		.filter(isPresetIconElementKey)
		.map((k) => presetIconSlotIdFromElementKey(k))
		.filter((id) => bySlot[id] != null);
	return [...new Set([...fromSlots, ...fromKeys])];
}

function newSlotId(): string {
	return typeof crypto !== "undefined" && crypto.randomUUID
		? crypto.randomUUID().replace(/-/g, "").slice(0, 10)
		: `s${Date.now().toString(36)}`;
}

export function resolveCanvasElements(
	content: ItemContent,
	materialType: MaterialType,
	regionW: number,
	regionH: number,
	policy: CanvasContentPolicy,
	hasLogoImage: boolean,
	logoRequired = false,
): Record<string, CanvasElementRect> {
	const defaults = defaultCanvasElements(
		materialType,
		regionW,
		regionH,
		policy,
		{
			hasLogoImage,
			logoRequired,
			logoTextDismissed: Boolean(
				content.dismissedCanvasElementKeys?.includes("logoText"),
			),
		},
	);
	const stored = content.canvasElements ?? {};
	const keys = new Set<string>([
		...Object.keys(defaults),
		...Object.keys(stored).filter(
			(k) =>
				!isExtraIconElementKey(k) &&
				!isTextSlotElementKey(k) &&
				!isPresetIconElementKey(k),
		),
	]);

	const out: Record<string, CanvasElementRect> = {};
	for (const key of keys) {
		const base = stored[key] ?? defaults[key as CoreCanvasElementKey];
		if (!base) continue;
		out[key] = clampElementRect(base, regionW, regionH);
	}

	const slotIds = collectExtraIconSlotIds(content);
	let maxZ = Math.max(0, ...Object.values(out).map((r) => r.zIndex));
	for (let i = 0; i < slotIds.length; i++) {
		const id = slotIds[i];
		const elKey = extraIconElementKey(id);
		const base =
			stored[elKey] ??
			defaultExtraIconRect(regionW, regionH, i, maxZ + 1 + i);
		out[elKey] = clampElementRect(base, regionW, regionH);
	}

	maxZ = Math.max(maxZ, ...Object.values(out).map((r) => r.zIndex));
	const textIds = collectTextSlotIds(content);
	for (let i = 0; i < textIds.length; i++) {
		const id = textIds[i];
		const elKey = textSlotElementKey(id);
		const base =
			stored[elKey] ??
			defaultTextSlotRect(regionW, regionH, i, maxZ + 1 + i);
		out[elKey] = clampElementRect(base, regionW, regionH);
	}

	maxZ = Math.max(maxZ, ...Object.values(out).map((r) => r.zIndex));
	const presetIds = collectPresetIconSlotIds(content);
	for (let i = 0; i < presetIds.length; i++) {
		const id = presetIds[i];
		const elKey = presetIconElementKey(id);
		const presetId = content.presetIconBySlot?.[id];
		const base =
			stored[elKey] ??
			defaultPresetIconRect(
				regionW,
				regionH,
				i,
				maxZ + 1 + i,
				presetId,
			);
		out[elKey] = clampElementRect(base, regionW, regionH, {
			presetGlyph: true,
		});
	}

	return out;
}

function defaultTextSlotRect(
	regionW: number,
	regionH: number,
	index: number,
	zIndex: number,
): CanvasElementRect {
	const pad = 0.8;
	const w = regionW - pad * 2;
	const h = Math.min(
		Math.max(MIN_H, regionH - pad * 2),
		Math.max(3.5, regionH * 0.24),
	);
	const rawY = pad + index * (h + pad * 0.5);
	const yMm = Math.max(0, Math.min(rawY, Math.max(0, regionH - h)));
	return {
		xMm: pad,
		yMm,
		widthMm: w,
		heightMm: h,
		zIndex,
	};
}

/** 在可编辑区内新增一个附加图标槽（须自行 merge 到 ItemContent）。 */
export function buildAddExtraIconPatch(
	content: ItemContent,
	materialType: MaterialType,
	regionW: number,
	regionH: number,
	policy: CanvasContentPolicy,
	hasLogoImage: boolean,
	logoRequired: boolean,
): Partial<ItemContent> {
	const slots = collectExtraIconSlotIds(content);
	if (slots.length >= MAX_EXTRA_ICON_SLOTS) return {};

	const id = newSlotId();

	const elements = resolveCanvasElements(
		content,
		materialType,
		regionW,
		regionH,
		policy,
		hasLogoImage,
		logoRequired,
	);
	const maxZ = Math.max(0, ...Object.values(elements).map((r) => r.zIndex));
	const rect = defaultExtraIconRect(regionW, regionH, slots.length, maxZ + 1);

	return {
		extraIconSlotIds: [...slots, id],
		canvasElements: {
			...content.canvasElements,
			[extraIconElementKey(id)]: rect,
		},
	};
}

/** buildAddExtraIconPatch 的语义别名：客户「图片」槽。 */
export const buildAddCustomerImagePatch = buildAddExtraIconPatch;

function findNonOverlappingTextSlotRect(
	occupied: readonly { key: string; rect: CanvasElementRect }[],
	regionW: number,
	regionH: number,
	index: number,
	zIndex: number,
): CanvasElementRect {
	const existingRects = occupied.map((o) => o.rect);
	const pad = Math.min(0.8, regionW * 0.04, regionH * 0.08);
	const w = Math.max(MIN_W, regionW - pad * 2);
	const h = Math.min(
		Math.max(MIN_H, regionH - pad * 2),
		Math.max(3.2, Math.min(5.5, regionH * 0.22)),
	);
	const minY = regionH > h + pad * 2 ? pad : 0;
	const maxY = Math.max(minY, regionH - h - minY);
	const preferredBottom = maxY;
	const defaultY = defaultTextSlotRect(regionW, regionH, index, zIndex).yMm;

	const rawCandidates = [preferredBottom, minY, defaultY];
	for (const r of existingRects) {
		rawCandidates.push(r.yMm + r.heightMm + 0.3, r.yMm - h - 0.3);
	}
	for (let y = minY; y <= maxY; y += 1) {
		rawCandidates.push(y);
	}
	const seen = new Set<number>();
	const candidates: number[] = [];
	for (const raw of rawCandidates) {
		const y = Math.round(Math.max(minY, Math.min(maxY, raw)) * 10) / 10;
		if (!seen.has(y)) {
			seen.add(y);
			candidates.push(y);
		}
	}

	const overlapMetrics = (y: number, slotH: number) =>
		occupied.reduce(
			(acc, { key, rect: r }) => {
				const ox = Math.max(0, Math.min(pad + w, r.xMm + r.widthMm) - Math.max(pad, r.xMm));
				const oy = Math.max(0, Math.min(y + slotH, r.yMm + r.heightMm) - Math.max(y, r.yMm));
				const area = ox * oy;
				if (area > 0.01) {
					const weight = key === "logoText" || key === "logoImage" ? 1.5 : 1;
					acc.raw += area;
					acc.weighted += area * weight;
					acc.count += 1;
				}
				return acc;
			},
			{ raw: 0, weighted: 0, count: 0 },
		);

	let bestY = preferredBottom;
	let bestH = h;
	let bestOverlap = Number.POSITIVE_INFINITY;
	let bestWeighted = Number.POSITIVE_INFINITY;
	let bestCount = Number.POSITIVE_INFINITY;
	let bestTie = Number.POSITIVE_INFINITY;
	for (const y of candidates) {
		const { raw: ov, weighted, count } = overlapMetrics(y, h);
		// Prefer zero overlap toward lower open space; when forced to overlap (e.g., 4-band care label), protect primary logo layers and keep defaultY away from the bottom clip edge.
		const tie =
			ov > 0.01
				? Math.abs(y - defaultY)
				: Math.abs(y - preferredBottom) * 0.5 + Math.abs(y - defaultY) * 0.2;
		const better =
			weighted < bestWeighted - 0.001 ||
			(Math.abs(weighted - bestWeighted) <= 0.001 &&
				(count < bestCount || (count === bestCount && tie < bestTie)));
		if (better) {
			bestOverlap = ov;
			bestWeighted = weighted;
			bestCount = count;
			bestTie = tie;
			bestY = y;
		}
	}

	if (bestOverlap > 0.01 && existingRects.length > 0) {
		// Check contiguous vertical free gaps for a tighter non-overlapping fit.
		const intervals = existingRects
			.map((r) => [Math.max(0, r.yMm), Math.min(regionH, r.yMm + r.heightMm)] as const)
			.filter(([a, b]) => b > a)
			.sort((a, b) => a[0] - b[0]);
		const merged: Array<[number, number]> = [];
		for (const [start, end] of intervals) {
			const last = merged[merged.length - 1];
			if (last && start <= last[1]) last[1] = Math.max(last[1], end);
			else merged.push([start, end]);
		}
		const minGap = Math.max(MIN_H, 2.2);
		let cursor = 0;
		let largestGap: { start: number; size: number } | null = null;
		for (const [start, end] of merged) {
			const size = start - cursor;
			if (size >= minGap && (!largestGap || size > largestGap.size)) {
				largestGap = { start: cursor, size };
			}
			cursor = Math.max(cursor, end);
		}
		const tailSize = regionH - cursor;
		if (tailSize >= minGap && (!largestGap || tailSize > largestGap.size)) {
			largestGap = { start: cursor, size: tailSize };
		}
		if (largestGap) {
			bestY = largestGap.start + 0.1;
			bestH = Math.min(h, Math.max(MIN_H, largestGap.size - 0.2));
		}
	}

	return {
		xMm: Math.round(pad * 10) / 10,
		yMm: Math.round(bestY * 10) / 10,
		widthMm: Math.round(w * 10) / 10,
		heightMm: Math.round(bestH * 10) / 10,
		zIndex,
		fitText: true,
	};
}

/** 在可编辑区内新增一条自由文字槽。 */
export function buildAddTextSlotPatch(
	content: ItemContent,
	materialType: MaterialType,
	regionW: number,
	regionH: number,
	policy: CanvasContentPolicy,
	hasLogoImage: boolean,
	logoRequired: boolean,
	initialText = "",
): Partial<ItemContent> {
	const slots = collectTextSlotIds(content);
	if (slots.length >= MAX_TEXT_SLOTS) return {};

	const id = newSlotId();
	const elements = resolveCanvasElements(
		content,
		materialType,
		regionW,
		regionH,
		policy,
		hasLogoImage,
		logoRequired,
	);
	const dismissed = new Set(content.dismissedCanvasElementKeys ?? []);
	const occupied = Object.entries(elements)
		.filter(([key]) => !dismissed.has(key))
		.map(([key, rect]) => ({ key, rect }));
	const maxZ = Math.max(0, ...Object.values(elements).map((r) => r.zIndex));
	const rect = findNonOverlappingTextSlotRect(
		occupied,
		regionW,
		regionH,
		slots.length,
		maxZ + 1,
	);

	return {
		textSlotIds: [...slots, id],
		textSlotText: { ...(content.textSlotText ?? {}), [id]: initialText },
		canvasElements: {
			...content.canvasElements,
			[textSlotElementKey(id)]: rect,
		},
	};
}

function withDismissedSlot(
	content: ItemContent,
	key: string,
): string[] {
	const prev = content.dismissedCanvasElementKeys ?? [];
	return prev.includes(key) ? prev : [...prev, key];
}

function withoutDismissedSlot(content: ItemContent, key: string): string[] {
	return (content.dismissedCanvasElementKeys ?? []).filter((k) => k !== key);
}

function careCorePolicyAllows(
	key: CoreCanvasElementKey,
	policy: CanvasContentPolicy,
): boolean {
	switch (key) {
		case "composition":
			return Boolean(policy.composition);
		case "careTextZh":
			return Boolean(policy.careTextZh);
		case "sizeLabel":
			return Boolean(policy.sizeLabel);
		case "careSymbols":
			return Boolean(policy.careSymbols);
		default:
			return false;
	}
}

/** 该图层是否可从列表/画布删除（工厂固定槽如成分/尺码等除外）。 */
export function canvasElementIsDeletable(
	key: CanvasElementKey,
	ctx: CanvasElementVisibilityContext,
): boolean {
	if (isTextSlotElementKey(key)) return true;
	if (isExtraIconElementKey(key)) return true;
	if (isPresetIconElementKey(key)) return true;
	if (key === "logoImage") {
		return ctx.policy.logoImage;
	}
	if (key === "logoText") {
		return ctx.policy.logoText !== false;
	}
	if (key === "brandName") {
		return Boolean(ctx.policy.brandName);
	}
	if (
		key === "composition" ||
		key === "careTextZh" ||
		key === "sizeLabel" ||
		key === "careSymbols"
	) {
		return careCorePolicyAllows(key, ctx.policy);
	}
	return false;
}

/** 从 dismissed 列表加回固定槽（不写默认文案）。 */
export function buildRestoreDismissedCanvasElementPatch(
	content: ItemContent,
	key: CoreCanvasElementKey,
	policy: CanvasContentPolicy,
): Partial<ItemContent> {
	if (!careCorePolicyAllows(key, policy)) return {};
	if (!content.dismissedCanvasElementKeys?.includes(key)) return {};
	return {
		dismissedCanvasElementKeys: withoutDismissedSlot(content, key),
	};
}

/** 成衣面料预设等批量加回洗标核心槽。 */
export function buildRestoreDismissedCareCoreSlotsPatch(
	content: ItemContent,
	policy: CanvasContentPolicy,
	keys: readonly CoreCanvasElementKey[],
): Partial<ItemContent> {
	const dismissed = content.dismissedCanvasElementKeys ?? [];
	const toRestore = keys.filter(
		(k) => dismissed.includes(k) && careCorePolicyAllows(k, policy),
	);
	if (toRestore.length === 0) return {};
	let next = dismissed;
	for (const k of toRestore) {
		next = next.filter((x) => x !== k);
	}
	return { dismissedCanvasElementKeys: next };
}

/** 从画布与元素列表移除一层；返回可传入 mergeItemContent 的 patch。 */
export function buildRemoveCanvasElementPatch(
	content: ItemContent,
	key: CanvasElementKey,
	ctx: CanvasElementVisibilityContext,
	logoImageParamKey?: string,
): Partial<ItemContent> & { removeCanvasElementKeys?: string[] } {
	if (!canvasElementIsDeletable(key, ctx)) return {};

	const removeCanvasElementKeys = [key];
	const patch: Partial<ItemContent> & {
		removeCanvasElementKeys?: string[];
	} = { removeCanvasElementKeys };

	if (isTextSlotElementKey(key)) {
		const slotId = textSlotIdFromElementKey(key);
		const ids = collectTextSlotIds(content).filter((id) => id !== slotId);
		const { [slotId]: _drop, ...restText } = content.textSlotText ?? {};
		patch.textSlotIds = ids;
		patch.textSlotText = Object.keys(restText).length ? restText : {};
		if (content.textSlotStyles && slotId in content.textSlotStyles) {
			const { [slotId]: _dropStyle, ...restStyles } =
				content.textSlotStyles;
			patch.textSlotStyles = restStyles;
		}
		return patch;
	}

	if (isExtraIconElementKey(key)) {
		const slotId = extraIconSlotIdFromElementKey(key);
		const ids = collectExtraIconSlotIds(content).filter(
			(id) => id !== slotId,
		);
		patch.extraIconSlotIds = ids;
		const stripped = removeParamImage(
			content,
			extraIconParamKey(slotId),
		);
		patch.paramImages = stripped.paramImages;
		return patch;
	}

	if (isPresetIconElementKey(key)) {
		const slotId = presetIconSlotIdFromElementKey(key);
		const ids = collectPresetIconSlotIds(content).filter(
			(id) => id !== slotId,
		);
		const { [slotId]: _drop, ...restPreset } =
			content.presetIconBySlot ?? {};
		patch.presetIconSlotIds = ids;
		patch.presetIconBySlot = restPreset;
		if (content.presetIconColors?.[slotId]) {
			patch.presetIconColors = { [slotId]: "" };
		}
		return patch;
	}

	if (key === "logoImage" && logoImageParamKey) {
		const stripped = removeParamImage(content, logoImageParamKey);
		patch.paramImages = stripped.paramImages;
		patch.dismissedCanvasElementKeys = withDismissedSlot(content, key);
		return patch;
	}

	if (key === "logoText" || key === "brandName") {
		patch.dismissedCanvasElementKeys = withDismissedSlot(content, key);
		if (key === "logoText") patch.logoText = "";
		if (key === "brandName") patch.brandName = "";
		return patch;
	}

	if (key === "composition" || key === "careTextZh" || key === "sizeLabel") {
		patch.dismissedCanvasElementKeys = withDismissedSlot(content, key);
		if (key === "composition") patch.composition = "";
		if (key === "careTextZh") patch.careTextZh = "";
		if (key === "sizeLabel") patch.sizeLabel = "";
		return patch;
	}

	if (key === "careSymbols") {
		patch.dismissedCanvasElementKeys = withDismissedSlot(content, key);
		patch.careSymbols = [];
		return patch;
	}

	return {};
}

/** 从目录插入一个预设图标图层。 */
export function buildAddPresetIconPatch(
	content: ItemContent,
	materialType: MaterialType,
	regionW: number,
	regionH: number,
	policy: CanvasContentPolicy,
	hasLogoImage: boolean,
	logoRequired: boolean,
	presetIconId: string,
): Partial<ItemContent> {
	const slots = collectPresetIconSlotIds(content);
	if (slots.length >= MAX_PRESET_ICON_SLOTS) return {};

	const id = newSlotId();
	const elements = resolveCanvasElements(
		content,
		materialType,
		regionW,
		regionH,
		policy,
		hasLogoImage,
		logoRequired,
	);
	const maxZ = Math.max(0, ...Object.values(elements).map((r) => r.zIndex));
	const rect = defaultPresetIconRect(
		regionW,
		regionH,
		slots.length,
		maxZ + 1,
		presetIconId,
	);

	return {
		presetIconSlotIds: [...slots, id],
		presetIconBySlot: {
			...(content.presetIconBySlot ?? {}),
			[id]: presetIconId,
		},
		canvasElements: {
			...content.canvasElements,
			[presetIconElementKey(id)]: rect,
		},
	};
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
	content?: ItemContent,
): boolean {
	if (content?.dismissedCanvasElementKeys?.includes(key)) {
		return false;
	}
	if (isExtraIconElementKey(key)) return true;
	if (isTextSlotElementKey(key)) return true;
	if (isPresetIconElementKey(key)) {
		const slotId = presetIconSlotIdFromElementKey(key);
		return Boolean(content?.presetIconBySlot?.[slotId]);
	}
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
		case "careTextZh":
			return Boolean(ctx.policy.careTextZh);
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
	elements: Record<string, CanvasElementRect>,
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
		canvasElementIsVisible(key, ctx, content),
	);
	return sortCanvasElementKeysFrontFirst(keys, elements);
}

export function bumpZIndex(
	elements: CanvasElementsMap,
	key: string,
	direction: "forward" | "back",
): CanvasElementsMap {
	const rects = Object.entries(elements).filter(
		(entry): entry is [string, CanvasElementRect] => entry[1] != null,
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