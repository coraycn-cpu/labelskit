import type { StylePreview } from "./catalog";

/** 画布底色色块（与参数 baseColor「常见取值」对齐） */
export const CANVAS_BASE_COLOR_SWATCHES = [
	{ value: "#f5f2eb", label: "本白" },
	{ value: "#1a1a1a", label: "黑" },
	{ value: "#1e3a5f", label: "藏青" },
	{ value: "#fafafa", label: "漂白" },
	{ value: "#536457", label: "苔绿" },
	{ value: "#a24f3f", label: "砖红" },
] as const;

export const STYLE_TONE_OPTIONS: readonly {
	id: StylePreview["tone"];
	label: string;
	baseColor: string;
	textColor: string;
}[] = [
	{ id: "paper", label: "本白", baseColor: "#f5f2eb", textColor: "#252422" },
	{ id: "ink", label: "炭黑", baseColor: "#1a1a1a", textColor: "#FBFAF6" },
	{ id: "linen", label: "亚麻浅灰", baseColor: "#ede6d6", textColor: "#252422" },
	{ id: "moss", label: "苔绿", baseColor: "#536457", textColor: "#FBFAF6" },
	{ id: "ochre", label: "赭金", baseColor: "#b6843c", textColor: "#FBFAF6" },
] as const;

export function baseColorForStyleTone(tone?: StylePreview["tone"]): string {
	const hit = STYLE_TONE_OPTIONS.find((item) => item.id === tone);
	return hit?.baseColor ?? "#f5f2eb";
}

export function baseColorLabelForHex(hex: string | undefined): string | undefined {
	if (!hex) return undefined;
	const hit = CANVAS_BASE_COLOR_SWATCHES.find(
		(s) => s.value.toLowerCase() === hex.toLowerCase(),
	);
	return hit?.label;
}

/** 从材质预设名推断默认底色（黑缎面等深色应联动画布底色） */
export function inferBaseColorFromMaterial(
	material: string | undefined,
): string | undefined {
	if (!material?.trim()) return undefined;
	const m = material.toLowerCase();
	if (
		m.includes("黑") ||
		m.includes("black") ||
		m.includes("ink") ||
		m.includes("炭")
	) {
		return "#1a1a1a";
	}
	if (m.includes("藏青") || m.includes("navy")) {
		return "#1e3a5f";
	}
	if (m.includes("漂白") || m.includes("bleach")) {
		return "#fafafa";
	}
	if (
		m.includes("本白") ||
		m.includes("本色") ||
		m.includes("白") ||
		m.includes("white")
	) {
		return "#f5f2eb";
	}
	return undefined;
}

export function isDarkBaseColor(hex: string | undefined): boolean {
	if (!hex?.startsWith("#") || hex.length < 7) return false;
	const r = Number.parseInt(hex.slice(1, 3), 16);
	const g = Number.parseInt(hex.slice(3, 5), 16);
	const b = Number.parseInt(hex.slice(5, 7), 16);
	if ([r, g, b].some((n) => Number.isNaN(n))) return false;
	return (r * 299 + g * 587 + b * 114) / 1000 < 140;
}

export function defaultTextColorForBaseColor(hex?: string): string {
	return isDarkBaseColor(hex) ? "#FBFAF6" : "#252422";
}