/** 洗涤符号组 careSymbols[] ↔ 预设图标目录 id / 展示字形 */

import { findPresetIconDefinition } from "./canvas-preset-icons";
import {
	CARE_SYMBOL_CATALOG,
	careSymbolPresetIconId,
	findCareSymbolDefinition,
} from "./care-symbols";

export const CARE_SYMBOL_PRESET_ICON_ID: Record<string, string> =
	Object.fromEntries(
		CARE_SYMBOL_CATALOG.map((d) => [
			d.id,
			careSymbolPresetIconId(d.id),
		]),
	);

export function presetIconIdForCareSymbol(sym: string): string | undefined {
	if (!findCareSymbolDefinition(sym)) return undefined;
	return careSymbolPresetIconId(sym);
}

export function glyphForCareSymbol(sym: string): string | undefined {
	const fromCatalog = findCareSymbolDefinition(sym)?.glyph;
	if (fromCatalog) return fromCatalog;
	const presetId = careSymbolPresetIconId(sym);
	return findPresetIconDefinition(presetId)?.glyph;
}