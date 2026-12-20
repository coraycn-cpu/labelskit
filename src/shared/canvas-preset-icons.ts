/**
 * 画布预设图标目录（客户插入为独立图层，非 Logo 图）。
 */

import type { LabelKind } from "./woven-taxonomy";
import { carePresetIconDefinitions } from "./care-symbols";

export type PresetIconCategory = "registered" | "care" | "line";

export interface PresetIconDefinition {
	id: string;
	label: string;
	category: PresetIconCategory;
	/** 画布内展示的简写（洗涤符号等） */
	glyph: string;
}

const CARE_PRESETS: PresetIconDefinition[] = carePresetIconDefinitions().map(
	(d) => ({
		...d,
		category: "care" as const,
	}),
);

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

/** 洗水符号类预设仅洗标展示；主唛与码标可用 ® 与线条。 */
export function presetIconsForLabelKind(
	labelKind: LabelKind,
): PresetIconDefinition[] {
	return CANVAS_PRESET_ICON_CATALOG.filter((p) => {
		if (p.category === "care" && labelKind !== "care") return false;
		return true;
	});
}