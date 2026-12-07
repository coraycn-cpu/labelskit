/** 画布底色色块（与参数 baseColor「常见取值」对齐） */
export const CANVAS_BASE_COLOR_SWATCHES = [
	{ value: "#f5f2eb", label: "本白" },
	{ value: "#1a1a1a", label: "黑" },
	{ value: "#1e3a5f", label: "藏青" },
	{ value: "#fafafa", label: "漂白" },
] as const;

export function baseColorLabelForHex(hex: string | undefined): string | undefined {
	if (!hex) return undefined;
	const hit = CANVAS_BASE_COLOR_SWATCHES.find(
		(s) => s.value.toLowerCase() === hex.toLowerCase(),
	);
	return hit?.label;
}