/**
 * 空白标「预览设计稿」标面内容：优先运营确认的 sampleReference，否则回落公司模板示例。
 * 规格线稿（blank-label-preview）不读取本模块。
 */

import type { MaterialType, StylePreview } from "./catalog";
import { findPresetIconDefinition } from "./canvas-preset-icons";
import { findCareSymbolDefinition, normalizeCareSymbolOrder } from "./care-symbols";
import {
	findGarmentFabricPreset,
	matchGarmentFabricComposition,
} from "./garment-fabric-presets";
import type { SampleReference } from "./sample-analysis";
import type { TemplateSewingSpecValues } from "./sewing-spec";

export interface BlankLabelFacePreview {
	logoText: string;
	subtitle?: string;
	sizeLabel?: string;
	composition?: string;
	careTextZh?: string;
	careSymbols?: string[];
}

const CARE_TEMPLATE_COMPOSITION = "面料：棉 80% · 聚酯纤维 20%（模板示例）";

/** 将样片核对栏的预设图标 id 转为 careSymbols[]；非护理类与未知 id 丢弃。 */
export function careSymbolIdsFromSampleIconIds(
	iconIds: string[] | undefined,
): string[] {
	if (!iconIds?.length) return [];
	const symbols: string[] = [];
	for (const iconId of iconIds) {
		const preset = findPresetIconDefinition(iconId);
		if (!preset || preset.category !== "care") continue;
		const symbolId = iconId.startsWith("care_")
			? iconId.slice("care_".length)
			: iconId;
		if (findCareSymbolDefinition(symbolId)) {
			symbols.push(symbolId);
		}
	}
	return normalizeCareSymbolOrder([...new Set(symbols)]);
}

function defaultCareFallback() {
	return findGarmentFabricPreset("cotton_poly_80_20")!;
}

function careFallbackForComposition(composition: string) {
	return matchGarmentFabricComposition(composition) ?? defaultCareFallback();
}

/** 解析洗水标标面字段（成分、洗涤说明、护理符号）。 */
export function resolveCareFacePreview(
	brandMark: string,
	sampleReference?: SampleReference,
): Pick<
	BlankLabelFacePreview,
	"logoText" | "composition" | "careTextZh" | "careSymbols"
> {
	const mark = (brandMark ?? "").trim() || "样式参考";
	const fallback = defaultCareFallback();
	const sampleComposition = sampleReference?.composition?.trim();
	const composition = sampleComposition || CARE_TEMPLATE_COMPOSITION;
	const fabric = sampleComposition
		? careFallbackForComposition(sampleComposition)
		: fallback;
	const sampleCareText = sampleReference?.printedText?.trim();
	const sampleSymbols = careSymbolIdsFromSampleIconIds(sampleReference?.iconIds);
	return {
		logoText: mark,
		composition,
		careTextZh: sampleCareText || fabric.careTextZh,
		careSymbols:
			sampleSymbols.length > 0 ? sampleSymbols : [...fabric.careSymbols],
	};
}

export function resolveBlankLabelFacePreview(
	materialType: MaterialType,
	brandMark: string,
	sewingSpec?: Pick<TemplateSewingSpecValues, "sampleReference">,
	preview?: Pick<StylePreview, "subtitle">,
): BlankLabelFacePreview {
	const mark = (brandMark ?? "").trim() || "样式参考";
	const subtitle = preview?.subtitle?.trim() || undefined;
	switch (materialType) {
		case "single_end_care_label":
			return { subtitle, ...resolveCareFacePreview(mark, sewingSpec?.sampleReference) };
		case "single_end_size_label":
			return {
				logoText: mark,
				subtitle,
				sizeLabel: mark.length <= 4 ? mark : "M / L / XL",
			};
		case "double_end_main_label":
		case "single_end_main_label":
			return { logoText: mark, subtitle };
		default:
			return { logoText: mark, subtitle };
	}
}
