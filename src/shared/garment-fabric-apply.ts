import {
	findGarmentFabricPreset,
	matchGarmentFabricComposition,
	type GarmentFabricPreset,
} from "./garment-fabric-presets";
import { buildRestoreDismissedCareCoreSlotsPatch } from "./canvas-element-layout";
import { canvasContentPolicy } from "./customer-canvas-policy";
import {
	DEFAULT_ITEM_CONTENT,
	type ItemContent,
} from "./item-content";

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
	return typeof value === "string" ? value.trim() : "";
}

export const FABRIC_PRESET_OVERWRITE_CONFIRM_MESSAGE =
	"成分、中文护理说明或洗涤符号已手动修改。应用新面料预设将覆盖这三项，是否继续？";

export const AUTO_CARE_OVERWRITE_CONFIRM_MESSAGE =
	"检测到护理说明或洗涤符号已手动修改。是否替换为匹配的护理推荐？取消会保存成分，并保留现有护理内容。";

const carePolicy = canvasContentPolicy("single_end_care_label");

function careValuesEqual(
	content: ItemContent,
	baseline: Pick<ItemContent, "careTextZh" | "careSymbols">,
): boolean {
	return normalizeCareText(content.careTextZh) === normalizeCareText(baseline.careTextZh) &&
		careSymbolsEqual(normalizeCareSymbols(content.careSymbols), normalizeCareSymbols(baseline.careSymbols));
}

export function hasManualCare(content: ItemContent): boolean {
	if (content.careRecommendationMode === "manual" ||
		content.dismissedCanvasElementKeys?.some((key) => key === "careTextZh" || key === "careSymbols")) {
		return true;
	}
	const preset = findGarmentFabricPreset(content.garmentFabricPresetId);
	if (preset) return !careValuesEqual(content, preset);
	const template = content.companyPresetContent;
	return (
		!(template && careValuesEqual(content, { careTextZh: template.careTextZh, careSymbols: template.careSymbols ?? [] })) &&
		!careValuesEqual(content, DEFAULT_ITEM_CONTENT) &&
		!careValuesEqual(content, { careSymbols: [] })
	);
}

export function buildCareFabricSelection(
	content: ItemContent,
	preset: GarmentFabricPreset,
): Partial<ItemContent> {
	return {
		...buildRestoreDismissedCareCoreSlotsPatch(content, carePolicy, ["composition", "careTextZh", "careSymbols"]),
		composition: preset.composition,
		careSymbols: [...preset.careSymbols],
		careTextZh: preset.careTextZh,
		garmentFabricPresetId: preset.id,
		careCompositionEntered: true,
		careRecommendationMode: "selected",
		careEditedFields: [],
	};
}

export function planCareCompositionCommit(content: ItemContent, input: string) {
	const composition = input.trim();
	const compositionOnly: Partial<ItemContent> = {
		...buildRestoreDismissedCareCoreSlotsPatch(content, carePolicy, ["composition"]),
		composition,
		careCompositionEntered: true,
	};
	const preset = matchGarmentFabricComposition(composition);
	if (!preset) return { compositionOnly };

	return {
		compositionOnly,
		recommendation: {
			patch: {
				...buildCareFabricSelection(content, preset),
				composition,
				careRecommendationMode: "automatic",
			} satisfies Partial<ItemContent>,
			confirm: hasManualCare(content),
		},
	};
}

export function currentCareRecommendation(content: ItemContent) {
	const preset = findGarmentFabricPreset(content.garmentFabricPresetId);
	if (!preset || hasManualCare(content) ||
		matchGarmentFabricComposition(content.composition)?.id !== preset.id) return;
	return { preset, automatic: content.careRecommendationMode === "automatic" };
}