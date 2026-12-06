import type { GarmentType, MaterialType } from "./catalog";
import type { DesignItemParams, DesignProjectContext } from "./design";
import { applyItemParamPatch } from "./item-params";
import { DEFAULT_PARAM_CONFIRMATIONS } from "./param-confirm";
import { DEFAULT_PARAMETER_SCHEMAS } from "./parameter-schemas";

export const MATERIAL_TYPE_LABELS: Record<MaterialType, string> = {
	care_label: "洗水标",
	main_label: "主唛",
	size_label: "码标",
	hangtag: "吊牌（占位）",
};

interface MaterialSeed {
	material: string;
	finishedWidthMm: number;
	finishedHeightMm: number;
	foldMethod: string;
	process: string;
	sewPlacement: string;
	sewEdge: string;
	moq: number;
	referencePriceCents: number;
	leadTimeDaysMin: number;
	leadTimeDaysMax: number;
}

const SEEDS: Record<MaterialType, MaterialSeed> = {
	care_label: {
		material: "涤棉缎面带",
		finishedWidthMm: 40,
		finishedHeightMm: 60,
		foldMethod: "中折",
		process: "缎面转印 · 超声波裁切",
		sewPlacement: "侧缝 · 上边车缝",
		sewEdge: "上缘 / 折入侧缝",
		moq: 500,
		referencePriceCents: 18,
		leadTimeDaysMin: 7,
		leadTimeDaysMax: 10,
	},
	main_label: {
		material: "高密度织唛",
		finishedWidthMm: 50,
		finishedHeightMm: 20,
		foldMethod: "对折",
		process: "高密度织唛 · 锁边",
		sewPlacement: "后领中间 · 两端夹缝",
		sewEdge: "两端夹缝边",
		moq: 300,
		referencePriceCents: 28,
		leadTimeDaysMin: 10,
		leadTimeDaysMax: 14,
	},
	size_label: {
		material: "缎面窄幅",
		finishedWidthMm: 25,
		finishedHeightMm: 15,
		foldMethod: "无折",
		process: "缎面转印 · 激光裁切",
		sewPlacement: "后领 · 上边车缝 / 与主唛叠缝",
		sewEdge: "上缘车缝",
		moq: 500,
		referencePriceCents: 12,
		leadTimeDaysMin: 7,
		leadTimeDaysMax: 10,
	},
	hangtag: {
		material: "350g 铜版纸",
		finishedWidthMm: 45,
		finishedHeightMm: 80,
		foldMethod: "无折",
		process: "四色印刷 · 覆膜（占位）",
		sewPlacement: "穿绳 / 挂钩（无车缝）",
		sewEdge: "—",
		moq: 200,
		referencePriceCents: 22,
		leadTimeDaysMin: 8,
		leadTimeDaysMax: 12,
	},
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
		material: seed.material,
		finishedWidthMm: seed.finishedWidthMm,
		finishedHeightMm: seed.finishedHeightMm,
		expandedWidthMm: seed.finishedWidthMm,
		expandedHeightMm: seed.finishedHeightMm,
		foldMethod: seed.foldMethod,
		process: seed.process,
		sewPlacement: seed.sewPlacement,
		sewEdge: seed.sewEdge,
		seamAllowanceMm: materialType === "hangtag" ? 0 : 3,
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

/** MVP material picker for custom / upload entry (excludes placeholder hangtag from primary flow if needed). */
export const CUSTOM_START_MATERIALS: MaterialType[] = [
	"care_label",
	"main_label",
	"size_label",
	"hangtag",
];

export function schemaForCustomStart(materialType: MaterialType) {
	return DEFAULT_PARAMETER_SCHEMAS[materialType];
}