import {
	findGarmentFabricPreset,
	type GarmentFabricPreset,
} from "./garment-fabric-presets";
import type { ItemContent } from "./item-content";

function normalizeCareSymbols(symbols: string[] | undefined): string[] {
	return Array.isArray(symbols) ? [...symbols] : [];
}

function careSymbolsEqual(a: string[], b: string[]): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) {
		if (a[i] !== b[i]) return false;
	}
	return true;
}

function normalizeCareText(value: string | undefined): string {
	return (value ?? "").trim();
}

/** 当前内容相对已选面料预设是否在「三件套」上被客户改过 */
export function customerDeviatedFromGarmentFabricPreset(
	content: ItemContent,
): boolean {
	const preset = findGarmentFabricPreset(content.garmentFabricPresetId);
	if (!preset) return false;

	if (content.composition.trim() !== preset.composition.trim()) return true;
	if (
		normalizeCareText(content.careTextZh) !==
		normalizeCareText(preset.careTextZh)
	) {
		return true;
	}
	if (
		!careSymbolsEqual(
			normalizeCareSymbols(content.careSymbols),
			normalizeCareSymbols(preset.careSymbols),
		)
	) {
		return true;
	}
	return false;
}

export function buildGarmentFabricPresetPatch(
	preset: GarmentFabricPreset,
): Pick<
	ItemContent,
	"composition" | "careSymbols" | "careTextZh" | "garmentFabricPresetId"
> {
	return {
		composition: preset.composition,
		careSymbols: [...preset.careSymbols],
		careTextZh: preset.careTextZh ?? "",
		garmentFabricPresetId: preset.id,
	};
}

export const FABRIC_PRESET_OVERWRITE_CONFIRM_MESSAGE =
	"成分、中文护理说明或洗涤符号已手动修改。应用新面料预设将覆盖这三项，是否继续？";