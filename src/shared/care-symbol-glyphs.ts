/** 洗涤符号组 careSymbols[] ↔ 预设图标目录 id / 展示字形 */

import { findPresetIconDefinition } from "./canvas-preset-icons";

export const CARE_SYMBOL_PRESET_ICON_ID: Record<string, string> = {
	wash_30: "care_wash_30",
	wash_40: "care_wash_40",
	hand_wash: "care_hand_wash",
	no_bleach: "care_no_bleach",
	bleach_non_chlorine: "care_bleach_non_chlorine",
	tumble_low: "care_tumble_low",
	line_dry: "care_line_dry",
	lay_flat: "care_lay_flat",
	iron_low: "care_iron_low",
	iron_medium: "care_iron_medium",
	dry_clean: "care_dry_clean",
	dryclean_P: "care_dryclean_P",
};

export function presetIconIdForCareSymbol(sym: string): string | undefined {
	return CARE_SYMBOL_PRESET_ICON_ID[sym];
}

export function glyphForCareSymbol(sym: string): string | undefined {
	const presetId = presetIconIdForCareSymbol(sym);
	if (!presetId) return undefined;
	return findPresetIconDefinition(presetId)?.glyph;
}