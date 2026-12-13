import {
	PRODUCT_TYPE_IDS,
	PRODUCT_TYPE_LABELS,
	type GarmentType,
	type MaterialType,
} from "./catalog";
import type { DesignItemParams, DesignProjectContext } from "./design";
import { applyItemParamPatch } from "./item-params";
import { DEFAULT_PARAM_CONFIRMATIONS } from "./param-confirm";
import { DEFAULT_PARAMETER_SCHEMAS } from "./parameter-schemas";
import { defaultTemplateSewingSpec } from "./sewing-spec";

export const MATERIAL_TYPE_LABELS: Record<MaterialType, string> =
	PRODUCT_TYPE_LABELS;

interface MaterialSeed {
	material: string;
	finishedWidthMm: number;
	finishedHeightMm: number;
	foldMethod: string;
	process: string;
	sewPlacement: string;
	sewEdge: string;
	foldBackMm?: number;
	sizePipMm?: number;
	seamAllowanceMm: number;
	moq: number;
	referencePriceCents: number;
	leadTimeDaysMin: number;
	leadTimeDaysMax: number;
}

function seedFromSewing(materialType: MaterialType): MaterialSeed {
	const spec = defaultTemplateSewingSpec(materialType);
	const foldMethod =
		materialType === "double_end_main_label"
			? "两端折"
			: materialType === "single_end_main_label"
				? "单端折"
				: materialType === "single_end_size_label"
					? "顶缝折"
					: "中折";
	const process =
		materialType === "single_end_care_label"
			? "缎面转印 · 超声波裁切"
			: "高密度织唛 · 锁边";
	const sewEdge =
		materialType === "double_end_main_label"
			? "两端夹缝边"
			: materialType === "single_end_care_label"
				? "上缘 / 折入侧缝"
				: "上缘车缝";
	return {
		material:
			materialType === "single_end_care_label"
				? "涤棉缎面带"
				: materialType === "single_end_size_label"
					? "缎面窄幅"
					: "高密度织唛",
		finishedWidthMm: spec.finishedWidthMm,
		finishedHeightMm: spec.finishedHeightMm,
		foldMethod,
		process,
		sewPlacement: spec.sewPlacement,
		sewEdge,
		foldBackMm: spec.foldBackMm,
		sizePipMm: spec.sizePipMm,
		seamAllowanceMm: spec.seamAllowanceMm ?? 3,
		moq: materialType === "double_end_main_label" ? 300 : 500,
		referencePriceCents:
			materialType === "double_end_main_label"
				? 28
				: materialType === "single_end_size_label"
					? 12
					: 18,
		leadTimeDaysMin: 7,
		leadTimeDaysMax: 14,
	};
}

const SEEDS: Record<MaterialType, MaterialSeed> = {
	double_end_main_label: seedFromSewing("double_end_main_label"),
	single_end_main_label: seedFromSewing("single_end_main_label"),
	single_end_size_label: seedFromSewing("single_end_size_label"),
	single_end_care_label: seedFromSewing("single_end_care_label"),
};

export type ProjectEntryOrigin =
	| "template"
	| "suite"
	| "custom"
	| "upload"
	| "duplicated";

export function buildCustomProjectContext(
	patch?: Partial<DesignProjectContext> & { entryOrigin?: ProjectEntryOrigin },
): DesignProjectContext {
	return {
		brandName: patch?.brandName ?? "YOUR BRAND",
		styleCode: patch?.styleCode ?? "CUSTOM-001",
		garmentTypes: patch?.garmentTypes ?? (["tee"] as GarmentType[]),
		targetLanguages: patch?.targetLanguages ?? ["English"],
		salesMarket: patch?.salesMarket ?? "欧美零售",
		sourceStyleId: patch?.sourceStyleId ?? "",
		sourceStyleName: patch?.sourceStyleName ?? "自定义参数",
		sourceStyleSlug: patch?.sourceStyleSlug ?? "custom",
		entryOrigin: patch?.entryOrigin ?? "custom",
	};
}

export function buildCustomItemParams(
	materialType: MaterialType,
	patch?: Partial<DesignItemParams>,
): DesignItemParams {
	const seed = SEEDS[materialType];
	const label = MATERIAL_TYPE_LABELS[materialType];
	const base: DesignItemParams = {
		materialType,
		templateId: "",
		templateSlug: "custom",
		templateName: `自定义 · ${label}`,
		materialId: null,
		material: seed.material,
		finishedWidthMm: seed.finishedWidthMm,
		finishedHeightMm: seed.finishedHeightMm,
		expandedWidthMm: seed.finishedWidthMm,
		expandedHeightMm: seed.finishedHeightMm,
		foldMethod: seed.foldMethod,
		process: seed.process,
		sewPlacement: seed.sewPlacement,
		sewEdge: seed.sewEdge,
		seamAllowanceMm: seed.seamAllowanceMm,
		foldBackMm: seed.foldBackMm,
		sizePipMm: seed.sizePipMm,
		quantity: seed.moq,
		foldLineRatio: 0.5,
		safetyInsetMm: 3,
		sewGuideOffsetMm: 0,
		leadTimeDaysMin: seed.leadTimeDaysMin,
		leadTimeDaysMax: seed.leadTimeDaysMax,
		moq: seed.moq,
		referencePriceCents: seed.referencePriceCents,
		referencePriceNote: "自定义参数初始参考价，最终以数量与工艺为准",
		paramConfirmations: { ...DEFAULT_PARAM_CONFIRMATIONS },
	};
	return applyItemParamPatch(base, patch ?? {});
}

export function customItemDisplayName(materialType: MaterialType): string {
	return `${MATERIAL_TYPE_LABELS[materialType]} · 自定义`;
}

export function usesCustomItemDefaults(context: DesignProjectContext): boolean {
	if (context.entryOrigin === "custom" || context.entryOrigin === "upload") {
		return true;
	}
	return !context.sourceStyleId;
}

/** 自定义入口可选的四类缝制产品类型 */
export const CUSTOM_START_MATERIALS: MaterialType[] = [...PRODUCT_TYPE_IDS];

export function schemaForCustomStart(materialType: MaterialType) {
	return DEFAULT_PARAMETER_SCHEMAS[materialType];
}
