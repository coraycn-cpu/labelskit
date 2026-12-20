import type {
	DesignItemParams,
	DesignProjectContext,
	RecommendedMaterial,
	StyleDetailExtras,
	StyleDetailPayload,
} from "../../shared/design";
import { applyItemParamPatch } from "../../shared/item-params";
import type {
	ParameterPresetRecord,
	ParameterSchemaRecord,
	TemplateRelationRecord,
} from "../../shared/template-admin";
import { modifiableFieldHints } from "../../shared/product-types";
import { physicalCaseAssetKeyFromSpec } from "../../shared/blank-label";
import {
	blankLabelSizeConstraints,
	defaultTemplateSewingSpec,
	type TemplateSewingSpecValues,
} from "../../shared/sewing-spec";
import type { MaterialType, StyleCard } from "./types";
import { catalogMeta } from "./seed";
import { formatWovenSpecSummary, sewEdgeLabelForFix } from "../../shared/woven-taxonomy";
import {
	defaultFoldLabelForTaxonomy,
	resolveWovenTaxonomyFromSpec,
} from "../../shared/sewing-spec";

export interface BuildStyleDetailOptions {
	templateVersion?: number;
	presets?: ParameterPresetRecord[];
	parameterSchema?: ParameterSchemaRecord | null;
	productTypeSpec?: import("../../shared/product-types").ProductTypeSpec;
	relations?: TemplateRelationRecord[];
	relatedStylesById?: Record<string, StyleCard>;
	/** 空白标上锁定的缝制数值 */
	sewingSpec?: TemplateSewingSpecValues;
}

function parseFinishedSizeMm(
	sizeLabel: string,
): { width: number; height: number } {
	const match = sizeLabel.match(/(\d+(?:\.\d+)?)\s*[×x]\s*(\d+(?:\.\d+)?)/i);
	if (!match) return { width: 40, height: 60 };
	return { width: Number(match[1]), height: Number(match[2]) };
}

function expandedForFold(
	finished: { width: number; height: number },
	foldMethod: string,
	materialType: MaterialType,
): { width: number; height: number } {
	if (
		foldMethod.includes("无折") ||
		foldMethod.includes("平标") ||
		foldMethod.includes("直切")
	) {
		return { ...finished };
	}
	if (foldMethod.includes("中心折")) {
		return { width: finished.width, height: finished.height * 2 };
	}
	if (materialType === "double_end_main_label" && foldMethod.includes("对折")) {
		return { width: finished.width, height: finished.height * 2 };
	}
	if (foldMethod.includes("中折") || foldMethod.includes("对折")) {
		return { width: finished.width, height: finished.height * 2 };
	}
	return {
		width: Math.round(finished.width * 1.05),
		height: Math.round(finished.height * 1.05),
	};
}

function defaultProcess(materialType: MaterialType, material: string): string {
	if (materialType === "single_end_care_label") {
		if (material.includes("缎面")) return "缎面转印 · 超声波裁切";
		if (material.includes("棉带")) return "棉带印刷 · 对折车缝";
		return "数码转印 · 激光裁切";
	}
	if (material.includes("织唛") || materialType.includes("main_label")) {
		return "高密度织唛 · 锁边";
	}
	if (material.includes("缎面")) return "缎面转印 · 超声波裁切";
	return "数码转印 · 激光裁切";
}

function defaultLanguages(style: StyleCard): string {
	if (style.name.includes("双语")) return "英文 + 德文";
	if (style.styleTags.includes("sport")) return "英文";
	if (style.styleTags.includes("natural")) return "英文 + 法文";
	return "英文";
}

function defaultSewEdge(style: StyleCard): string {
	if (style.wovenTaxonomy?.fixMethod) {
		return sewEdgeLabelForFix(style.wovenTaxonomy.fixMethod);
	}
	if (style.defaultSewPlacement.includes("两端夹缝")) return "两端夹缝边";
	if (style.defaultSewPlacement.includes("侧缝")) return "上缘 / 折入侧缝";
	if (style.defaultSewPlacement.includes("后领")) return "上缘车缝";
	return "上缘车缝";
}

function leadTimeFor(style: StyleCard): { min: number; max: number; label: string } {
	if (style.moq >= 150) {
		return { min: 10, max: 14, label: "10–14 天" };
	}
	if (style.styleTags.includes("vintage")) {
		return { min: 12, max: 18, label: "12–18 天" };
	}
	return { min: 7, max: 10, label: "7–10 天" };
}

function buildRecommended(
	style: StyleCard,
	relations: TemplateRelationRecord[],
	relatedStylesById: Record<string, StyleCard>,
): RecommendedMaterial[] {
	const materialLabels = Object.fromEntries(
		catalogMeta.materialTypes.map((m) => [m.id, m.label]),
	);
	const out: RecommendedMaterial[] = [];

	const ordered =
		relations.length > 0
			? [...relations].sort((a, b) => a.sortOrder - b.sortOrder)
			: (style.suiteMaterials ?? [])
					.filter((mt) => mt !== style.materialType)
					.map((mt, i) => ({
						id: String(i),
						templateId: style.id,
						relatedTemplateId: "",
						materialType: mt,
						sortOrder: i,
						reason: "",
					}));

	for (const rel of ordered) {
		if (rel.materialType === style.materialType) continue;
		const companion = rel.relatedTemplateId
			? relatedStylesById[rel.relatedTemplateId]
			: undefined;
		if (!companion) continue;
		out.push({
			materialType: rel.materialType,
			label: materialLabels[rel.materialType] ?? rel.materialType,
			styleId: companion.id,
			styleName: companion.name,
			reason:
				rel.reason ||
				(rel.materialType === "single_end_main_label"
					? "吊牌占位，可与当前系列同步品牌信息"
					: "同系列默认搭配，品牌视觉一致"),
		});
	}

	return out.slice(0, 4);
}

function applyPresetOverrides(
	base: DesignItemParams,
	preset: ParameterPresetRecord | undefined,
	style: StyleCard,
): DesignItemParams {
	if (!preset) return base;
	let next = applyItemParamPatch(base, preset.itemParams);
	if (preset.displayMaterial) next = { ...next, material: preset.displayMaterial };
	if (preset.displaySize) {
		const finished = parseFinishedSizeMm(preset.displaySize);
		next = applyItemParamPatch(next, {
			finishedWidthMm: finished.width,
			finishedHeightMm: finished.height,
		});
	}
	if (preset.itemParams.foldMethod) {
		const finished = {
			width: next.finishedWidthMm,
			height: next.finishedHeightMm,
		};
		const expanded = expandedForFold(
			finished,
			next.foldMethod,
			style.materialType,
		);
		next = {
			...next,
			expandedWidthMm: expanded.width,
			expandedHeightMm: expanded.height,
		};
	}
	return next;
}

export function buildStyleDetail(
	style: StyleCard,
	options: BuildStyleDetailOptions = {},
): StyleDetailPayload {
	const presets = options.presets ?? [];
	const defaultPreset =
		presets.find((p) => p.isDefault) ?? presets[0] ?? undefined;

	const sewingDefaults =
		options.sewingSpec ?? defaultTemplateSewingSpec(style.materialType);
	const material =
		defaultPreset?.displayMaterial ??
		defaultPreset?.itemParams.material ??
		style.defaultMaterial;
	const wovenTaxonomy = resolveWovenTaxonomyFromSpec(
		style.materialType,
		sewingDefaults,
	);
	const wovenSpecSummary = formatWovenSpecSummary(material, wovenTaxonomy);
	const foldForSize =
		defaultPreset?.itemParams.foldMethod ??
		style.defaultFold ??
		defaultFoldLabelForTaxonomy(wovenTaxonomy);
	const sizeLabel =
		defaultPreset?.displaySize ?? style.defaultSize;
	const finished = parseFinishedSizeMm(sizeLabel);
	const expanded = expandedForFold(
		finished,
		foldForSize,
		style.materialType,
	);
	const lead = leadTimeFor(style);
	const garmentLabels = style.garmentTypes
		.map((g) => catalogMeta.garmentTypes.find((x) => x.id === g)?.label ?? g)
		.join("、");

	const sizeConstraints = blankLabelSizeConstraints(
		style.materialType,
		sewingDefaults,
	);

	let itemDefaults: DesignItemParams = {
		materialType: style.materialType,
		templateId: style.id,
		templateSlug: style.slug,
		templateName: style.name,
		materialId: style.materialId ?? null,
		material,
		finishedWidthMm: finished.width,
		finishedHeightMm: finished.height,
		expandedWidthMm: expanded.width,
		expandedHeightMm: expanded.height,
		foldMethod: foldForSize,
		process: defaultProcess(style.materialType, material),
		sewPlacement:
			defaultPreset?.itemParams.sewPlacement ??
			sewingDefaults.sewPlacement ??
			style.defaultSewPlacement,
		sewEdge: defaultSewEdge(style),
		seamAllowanceMm: sewingDefaults.seamAllowanceMm ?? 3,
		foldBackMm: sewingDefaults.foldBackMm,
		sizePipMm: sewingDefaults.sizePipMm,
		blankLabelSizePresets: sizeConstraints.presets,
		blankLabelSizeBounds: sizeConstraints.bounds,
		physicalCaseAssetKey: physicalCaseAssetKeyFromSpec(sewingDefaults),
		wovenTaxonomy,
		wovenSpecSummary,
		quantity: style.moq,
		leadTimeDaysMin: lead.min,
		leadTimeDaysMax: lead.max,
		moq: style.moq,
		referencePriceCents: style.referencePriceCents,
		referencePriceNote: "最终价格以数量、工艺和配送配置为准",
		foldLineRatio: 0.5,
		safetyInsetMm: 3,
		sewGuideOffsetMm: 0,
	};

	itemDefaults = applyPresetOverrides(itemDefaults, defaultPreset, style);

	const projectDefaults: DesignProjectContext = {
		brandName: style.preview.brandMark,
		styleCode: style.slug.toUpperCase().slice(0, 18),
		garmentTypes: style.garmentTypes,
		targetLanguages: defaultLanguages(style).split(/\s*\+\s*/),
		salesMarket: "欧美零售",
		sourceStyleId: style.id,
		sourceStyleName: style.name,
		sourceStyleSlug: style.slug,
	};

	const extras: StyleDetailExtras = {
		applicableGarmentLabel: garmentLabels || "通用服装",
		expandedSizeLabel: `${itemDefaults.expandedWidthMm} × ${itemDefaults.expandedHeightMm} mm`,
		wovenSpecSummary: itemDefaults.wovenSpecSummary ?? wovenSpecSummary,
		process: itemDefaults.process,
		defaultLanguages: defaultLanguages(style),
		leadTimeLabel: lead.label,
		previewAspectRatio:
			itemDefaults.finishedWidthMm / itemDefaults.finishedHeightMm,
		modifiableFields: modifiableFieldHints(
			style.materialType,
			options.productTypeSpec,
		),
		recommendedMaterials: buildRecommended(
			style,
			options.relations ?? [],
			options.relatedStylesById ?? {},
		),
	};

	return {
		styleId: style.id,
		templateVersion: options.templateVersion,
		projectDefaults,
		itemDefaults,
		extras,
		parameterPresets: presets.length ? presets : undefined,
		activePresetId: defaultPreset?.id,
		parameterSchema: options.parameterSchema ?? undefined,
	};
}

export async function buildStyleDetailFromDb(
	style: StyleCard,
	load: () => Promise<BuildStyleDetailOptions>,
): Promise<StyleDetailPayload> {
	const options = await load();
	return buildStyleDetail(style, options);
}