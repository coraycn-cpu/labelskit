/**
 * 画布预设图标目录（客户插入为独立图层，非 Logo 图）。
 */

import type { LabelKind } from "./woven-taxonomy";

export type PresetIconCategory = "registered" | "care" | "line";

export interface PresetIconDefinition {
	id: string;
	label: string;
	category: PresetIconCategory;
	/** 画布内展示的简写（洗涤符号等） */
	glyph: string;
}

const CARE_PRESETS: PresetIconDefinition[] = [
	{ id: "care_wash_30", label: "洗涤 30°", category: "care", glyph: "30°" },
	{ id: "care_wash_40", label: "洗涤 40°", category: "care", glyph: "40°" },
	{ id: "care_hand_wash", label: "手洗", category: "care", glyph: "手洗" },
	{ id: "care_no_bleach", label: "不可漂白", category: "care", glyph: "✕漂" },
	{
		id: "care_bleach_non_chlorine",
		label: "非氯漂",
		category: "care",
		glyph: "△漂",
	},
	{ id: "care_tumble_low", label: "低温烘干", category: "care", glyph: "烘干" },
	{ id: "care_line_dry", label: "晾干", category: "care", glyph: "晾干" },
	{ id: "care_lay_flat", label: "平铺晾干", category: "care", glyph: "平铺" },
	{ id: "care_iron_low", label: "低温熨烫", category: "care", glyph: "熨低" },
	{ id: "care_iron_medium", label: "中温熨烫", category: "care", glyph: "熨中" },
	{ id: "care_dry_clean", label: "干洗", category: "care", glyph: "干洗" },
	{ id: "care_dryclean_P", label: "干洗 P", category: "care", glyph: "P" },
];

const REGISTERED_AND_LINES: PresetIconDefinition[] = [
	{
		id: "registered_mark",
		label: "注册商标 ®",
		category: "registered",
		glyph: "®",
	},
	{
		id: "line_horizontal",
		label: "横线",
		category: "line",
		glyph: "—",
	},
	{
		id: "line_vertical",
		label: "竖线",
		category: "line",
		glyph: "|",
	},
	{
		id: "line_dotted",
		label: "虚线",
		category: "line",
		glyph: "┈",
	},
];

export const CANVAS_PRESET_ICON_CATALOG: readonly PresetIconDefinition[] = [
	...REGISTERED_AND_LINES,
	...CARE_PRESETS,
];

const BY_ID = new Map(
	CANVAS_PRESET_ICON_CATALOG.map((p) => [p.id, p] as const),
);

export function findPresetIconDefinition(
	id: string,
): PresetIconDefinition | undefined {
	return BY_ID.get(id);
}

/** 主唛不展示洗水符号类预设；® 与线条各标种可用。 */
export function presetIconsForLabelKind(
	labelKind: LabelKind,
): PresetIconDefinition[] {
	return CANVAS_PRESET_ICON_CATALOG.filter((p) => {
		if (labelKind === "main" && p.category === "care") return false;
		return true;
	});
}