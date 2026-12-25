import {
	elementRectOutsideEditableRegion,
	isPresetIconElementKey,
	isTextSlotElementKey,
	presetIconSlotIdFromElementKey,
	resolveCanvasElements,
	textSlotIdFromElementKey,
} from "./canvas-element-layout";
import { inferBaseColorFromMaterial, isDarkBaseColor } from "./canvas-color-swatches";
import { deriveEditableRegionMm } from "./canvas-editable-region";
import { canvasContentPolicy } from "./customer-canvas-policy";
import { getProductTypeSpec } from "./product-types";
import type { DesignItemRecord } from "./design";
import type { ItemContent } from "./item-content";
import type { TextStyle, TextStyleField } from "./text-styles";

export type CanvasConflictCode =
	| "low_contrast"
	| "font_too_small"
	| "outside_region"
	| "element_overlap";

export interface CanvasConflict {
	code: CanvasConflictCode;
	message: string;
	elementKeys: string[];
}

export const MIN_READABLE_CONTRAST = 2.6;
export const MIN_READABLE_FONT_MM = 1.3;
export const AUTO_LIGHT_FG = "#FBFAF6";
export const AUTO_DARK_FG = "#252422";

function parseHexRgb(hex: string | undefined): [number, number, number] | null {
	if (!hex) return null;
	const clean = hex.trim().replace(/^#/, "");
	if (/^[0-9a-fA-F]{3}$/.test(clean)) {
		const r = Number.parseInt(clean[0] + clean[0], 16);
		const g = Number.parseInt(clean[1] + clean[1], 16);
		const b = Number.parseInt(clean[2] + clean[2], 16);
		return [r, g, b];
	}
	if (/^[0-9a-fA-F]{6}$/.test(clean)) {
		const r = Number.parseInt(clean.slice(0, 2), 16);
		const g = Number.parseInt(clean.slice(2, 4), 16);
		const b = Number.parseInt(clean.slice(4, 6), 16);
		return [r, g, b];
	}
	return null;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
	const channel = (v: number) => {
		const s = v / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG luminance contrast ratio between two hex colors (1..21). */
export function contrastRatio(hexA: string | undefined, hexB: string | undefined): number | null {
	const rgbA = parseHexRgb(hexA);
	const rgbB = parseHexRgb(hexB);
	if (!rgbA || !rgbB) return null;
	const l1 = relativeLuminance(rgbA);
	const l2 = relativeLuminance(rgbB);
	const hi = Math.max(l1, l2);
	const lo = Math.min(l1, l2);
	return (hi + 0.05) / (lo + 0.05);
}

export function autoTextColorForBase(baseHex: string): string {
	return isDarkBaseColor(baseHex) ? AUTO_LIGHT_FG : AUTO_DARK_FG;
}

export function resolveItemBaseColor(item: DesignItemRecord): string {
	return (
		item.content.canvasVisual?.baseColor ??
		inferBaseColorFromMaterial(item.params.material) ??
		(item.materialType === "single_end_care_label" ? "#fafafa" : "#f5f2eb")
	);
}

const TEXT_STYLE_FIELDS: readonly TextStyleField[] = [
	"logoText",
	"logoNote",
	"sizeLabel",
	"composition",
	"careTextZh",
];

function isLowContrast(fg: string | undefined, bg: string): boolean {
	if (!fg) return false;
	const ratio = contrastRatio(fg, bg);
	return ratio !== null && ratio < MIN_READABLE_CONTRAST;
}

/**
 * Returns a minimal content patch that flips only low-contrast explicit colors
 * (textStyles, textSlotStyles, presetIconColors) so they remain readable against `nextBaseColor`.
 */
export function buildContrastAutoFixPatch(
	item: DesignItemRecord,
	nextBaseColor: string,
): Partial<ItemContent> {
	const targetFg = autoTextColorForBase(nextBaseColor);
	const c = item.content;
	const patch: Partial<ItemContent> = {};

	const nextTextStyles: Partial<Record<TextStyleField, TextStyle>> = {};
	for (const field of TEXT_STYLE_FIELDS) {
		const style = c.textStyles?.[field];
		if (style?.color && isLowContrast(style.color, nextBaseColor)) {
			nextTextStyles[field] = { ...style, color: targetFg };
		}
	}
	if (Object.keys(nextTextStyles).length > 0) {
		patch.textStyles = nextTextStyles;
	}

	const nextSlotStyles: Record<string, TextStyle> = {};
	for (const [slotId, style] of Object.entries(c.textSlotStyles ?? {})) {
		if (style?.color && isLowContrast(style.color, nextBaseColor)) {
			nextSlotStyles[slotId] = { ...style, color: targetFg };
		}
	}
	if (Object.keys(nextSlotStyles).length > 0) {
		patch.textSlotStyles = nextSlotStyles;
	}

	const nextIconColors: Record<string, string> = {};
	for (const [slotId, color] of Object.entries(c.presetIconColors ?? {})) {
		if (color && isLowContrast(color, nextBaseColor)) {
			nextIconColors[slotId] = "";
		}
	}
	if (Object.keys(nextIconColors).length > 0) {
		patch.presetIconColors = nextIconColors;
	}

	if (
		c.canvasVisual?.borderFrame &&
		c.canvasVisual?.borderFrameColor &&
		isLowContrast(c.canvasVisual.borderFrameColor, nextBaseColor)
	) {
		patch.canvasVisual = {
			...(patch.canvasVisual ?? {}),
			borderFrameColor: "",
		};
	}

	return patch;
}

/**
 * Detects obvious design/production conflicts for non-designer customers:
 * - Low contrast between explicit text/icon colors and the label background
 * - Font size smaller than 1.3 mm (risks blurry weaving/printing)
 * - Elements placed outside the dashed editable safe area
 */
export function detectCanvasConflicts(item: DesignItemRecord): CanvasConflict[] {
	const bg = resolveItemBaseColor(item);
	const c = item.content;
	const dismissed = new Set(c.dismissedCanvasElementKeys ?? []);
	const conflicts: CanvasConflict[] = [];

	const lowContrastKeys: string[] = [];
	const smallFontKeys: string[] = [];

	for (const field of TEXT_STYLE_FIELDS) {
		if (dismissed.has(field)) continue;
		const style = c.textStyles?.[field];
		if (!style) continue;
		if (style.color && isLowContrast(style.color, bg)) {
			lowContrastKeys.push(field);
		}
		if (typeof style.fontSizeMm === "number" && style.fontSizeMm < MIN_READABLE_FONT_MM) {
			smallFontKeys.push(field);
		}
	}

	for (const slotId of c.textSlotIds ?? []) {
		const elKey = `text:${slotId}`;
		if (dismissed.has(elKey)) continue;
		const style = c.textSlotStyles?.[slotId];
		if (!style) continue;
		if (style.color && isLowContrast(style.color, bg)) {
			lowContrastKeys.push(elKey);
		}
		if (typeof style.fontSizeMm === "number" && style.fontSizeMm < MIN_READABLE_FONT_MM) {
			smallFontKeys.push(elKey);
		}
	}

	for (const [slotId, color] of Object.entries(c.presetIconColors ?? {})) {
		const elKey = `presetIcon:${slotId}`;
		if (dismissed.has(elKey)) continue;
		if (color && isLowContrast(color, bg)) {
			lowContrastKeys.push(elKey);
		}
	}

	if (
		c.canvasVisual?.borderFrame &&
		c.canvasVisual?.borderFrameColor &&
		isLowContrast(c.canvasVisual.borderFrameColor, bg)
	) {
		lowContrastKeys.push("borderFrame");
	}

	if (lowContrastKeys.length > 0) {
		conflicts.push({
			code: "low_contrast",
			message: `有 ${lowContrastKeys.length} 处文字或图标与当前底色对比度偏低，成品可能看不清。`,
			elementKeys: lowContrastKeys,
		});
	}

	if (smallFontKeys.length > 0) {
		conflicts.push({
			code: "font_too_small",
			message: `有 ${smallFontKeys.length} 处文字字号小于 ${MIN_READABLE_FONT_MM} mm，织造/印刷可能偏糊，建议调大。`,
			elementKeys: smallFontKeys,
		});
	}

	const region = deriveEditableRegionMm(item.materialType, item.params);
	if (region.width > 0 && region.height > 0) {
		const spec = getProductTypeSpec(item.materialType);
		const policy = canvasContentPolicy(item.materialType);
		const hasLogoImage = Boolean(
			spec &&
				c.paramImages?.some((img) => img.mimeType.startsWith("image/") && !img.paramKey.startsWith("extraIcon_")),
		);
		const elements = resolveCanvasElements(
			c,
			item.materialType,
			region.width,
			region.height,
			policy,
			hasLogoImage,
		);
		const outsideKeys: string[] = [];
		const visibleRects: Array<[string, { xMm: number; yMm: number; widthMm: number; heightMm: number }]> = [];
		for (const [key, rect] of Object.entries(elements)) {
			if (dismissed.has(key)) continue;
			if (isTextSlotElementKey(key)) {
				const slotId = textSlotIdFromElementKey(key);
				if (!(c.textSlotText?.[slotId] ?? "").trim()) continue;
			}
			if (isPresetIconElementKey(key)) {
				const slotId = presetIconSlotIdFromElementKey(key);
				if (!c.presetIconBySlot?.[slotId]) continue;
			}
			visibleRects.push([key, rect]);
			if (elementRectOutsideEditableRegion(rect, region.width, region.height, 0.2)) {
				outsideKeys.push(key);
			}
		}
		if (outsideKeys.length > 0) {
			conflicts.push({
				code: "outside_region",
				message: `有 ${outsideKeys.length} 处元素超出虚线可印安全区，可能被折边或车缝压住。`,
				elementKeys: outsideKeys,
			});
		}

		const overlappingKeys = new Set<string>();
		for (let i = 0; i < visibleRects.length; i += 1) {
			const [keyA, a] = visibleRects[i];
			const areaA = Math.max(0.01, a.widthMm * a.heightMm);
			for (let j = i + 1; j < visibleRects.length; j += 1) {
				const [keyB, b] = visibleRects[j];
				const overlapW = Math.min(a.xMm + a.widthMm, b.xMm + b.widthMm) - Math.max(a.xMm, b.xMm);
				const overlapH = Math.min(a.yMm + a.heightMm, b.yMm + b.heightMm) - Math.max(a.yMm, b.yMm);
				if (overlapW <= 0 || overlapH <= 0) continue;
				const interArea = overlapW * overlapH;
				const minArea = Math.min(areaA, Math.max(0.01, b.widthMm * b.heightMm));
				if (interArea / minArea >= 0.3) {
					overlappingKeys.add(keyA);
					overlappingKeys.add(keyB);
				}
			}
		}
		if (overlappingKeys.size > 0) {
			conflicts.push({
				code: "element_overlap",
				message: `有 ${overlappingKeys.size} 处文字或图标发生明显重叠，成品可能压字，请拖动调整位置。`,
				elementKeys: [...overlappingKeys],
			});
		}
	}

	return conflicts;
}
