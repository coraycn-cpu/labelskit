/** 画布底色色块（与参数 baseColor「常见取值」对齐） */
export const CANVAS_BASE_COLOR_SWATCHES = [
	{ value: "#f5f2eb", label: "本白" },
	{ value: "#1a1a1a", label: "黑" },
	{ value: "#1e3a5f", label: "藏青" },
	{ value: "#fafafa", label: "漂白" },
	{ value: "#536457", label: "苔绿" },
	{ value: "#a24f3f", label: "砖红" },
] as const;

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