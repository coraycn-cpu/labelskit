import { findPresetIconDefinition, presetIconsForLabelKind } from "./canvas-preset-icons";
import type { MaterialType } from "./catalog";
import { matchGarmentFabricComposition } from "./garment-fabric-presets";
import { defaultFoldLabelForTaxonomy, resolveWovenTaxonomyFromSpec, sewingShapeFor, syncMaterialTypeFromTaxonomy } from "./sewing-spec";
import type { ProductTemplateRecord } from "./template-admin";
import {
	FIX_METHOD_LABELS, INSTALL_PLACEMENT_LABELS, LABEL_KIND_LABELS, WOVEN_FOLD_LABELS,
	type LabelKind,
	type WovenTaxonomyFields,
} from "./woven-taxonomy";

type Evidence = "visible" | "ocr" | "inferred";
interface Finding<T> {
	value: T;
	source: Evidence;
}

export const SAMPLE_MEASUREMENT_KEYS = [
	"finishedWidthMm", "finishedHeightMm", "foldBackMm", "sizePipMm", "seamAllowanceMm",
] as const;
export type SampleMeasurementKey = typeof SAMPLE_MEASUREMENT_KEYS[number];
export const SAMPLE_TEXT_LIMIT = 1200;

/** Photograph observations, not the artwork or production instructions for a customer item. */
export interface SampleReference {
	assetKey: string;
	printedText?: string;
	composition?: string;
	iconIds?: string[];
}

export interface SampleFindings extends Partial<{
	[K in keyof WovenTaxonomyFields]: Finding<WovenTaxonomyFields[K]>;
}>, Partial<Record<SampleMeasurementKey, Finding<number>>> {
	material?: Finding<{ id: string; name: string }>;
	printedText?: Finding<string>;
	composition?: Finding<string>;
	iconIds?: Finding<string[]>;
}

export interface SampleAnalysisResult {
	assetKey: string;
	templateUpdatedAt: string;
	targetMaterialType: MaterialType;
	findings: SampleFindings;
}

export type SampleDraftGuard = Pick<SampleAnalysisResult, "assetKey" | "templateUpdatedAt">;

export type SampleFindingKey = keyof SampleFindings;
export const SAMPLE_FINDING_LABELS: Record<SampleFindingKey, string> = {
	labelKind: "标种", material: "标签材质", wovenFoldMethod: "折叠方式",
	fixMethod: "固定方式", installPlacement: "安装位置",
	finishedWidthMm: "成品宽", finishedHeightMm: "成品高", foldBackMm: "折位",
	sizePipMm: "码标可见高", seamAllowanceMm: "缝份",
	printedText: "可见印字", composition: "印刷面料成分", iconIds: "可见图标",
};

export function sampleFindingDisplay(key: SampleFindingKey, findings: SampleFindings): string {
	switch (key) {
		case "labelKind": return LABEL_KIND_LABELS[findings.labelKind!.value];
		case "material": return findings.material!.value.name;
		case "wovenFoldMethod": return WOVEN_FOLD_LABELS[findings.wovenFoldMethod!.value];
		case "fixMethod": return FIX_METHOD_LABELS[findings.fixMethod!.value];
		case "installPlacement": return INSTALL_PLACEMENT_LABELS[findings.installPlacement!.value];
		case "iconIds": return findings.iconIds!.value.map((id) => findPresetIconDefinition(id)?.label ?? id).join("、");
		case "printedText": return findings.printedText!.value;
		case "composition": {
			const text = findings.composition!.value;
			const preset = matchGarmentFabricComposition(text);
			return preset ? `${text}（匹配「${preset.label}」）` : text;
		}
		default: return `${findings[key]!.value} mm`;
	}
}

export function sampleReferenceIconOptions(labelKind: WovenTaxonomyFields["labelKind"]) {
	return presetIconsForLabelKind(labelKind);
}

export function sampleFabricLabel(composition: string | undefined) {
	return composition ? matchGarmentFabricComposition(composition)?.label : undefined;
}

/** Called only after the explicit review action; missing findings never clear existing fields. */
export function applySampleAnalysis(
	template: ProductTemplateRecord,
	analysis: SampleAnalysisResult,
): Partial<ProductTemplateRecord> {
	const f = analysis.findings;
	const sewing = { ...template.sewingSpec };
	const patch: Partial<ProductTemplateRecord> = { sewingSpec: sewing };
	if (f.labelKind) sewing.labelKind = f.labelKind.value;
	if (f.wovenFoldMethod) sewing.wovenFoldMethod = f.wovenFoldMethod.value;
	if (f.fixMethod) sewing.fixMethod = f.fixMethod.value;
	if (f.installPlacement) sewing.installPlacement = f.installPlacement.value;
	const taxonomy = resolveWovenTaxonomyFromSpec(template.materialType, sewing);
	patch.materialType = syncMaterialTypeFromTaxonomy(taxonomy);
	if (f.wovenFoldMethod) patch.defaultFold = defaultFoldLabelForTaxonomy(taxonomy);
	if (f.installPlacement) {
		const previousPlacement = resolveWovenTaxonomyFromSpec(template.materialType, template.sewingSpec).installPlacement;
		const defaults = new Set([
			"", INSTALL_PLACEMENT_LABELS[previousPlacement],
			...sewingShapeFor(template.materialType).sewPlacementOptions.map(({ value }) => value),
		]);
		// Update inherited location wording, but leave a factory's own seam note untouched.
		if (previousPlacement !== taxonomy.installPlacement &&
			defaults.has(template.defaultSewPlacement.trim()) && defaults.has(sewing.sewPlacement.trim())) {
			patch.defaultSewPlacement = sewing.sewPlacement = INSTALL_PLACEMENT_LABELS[taxonomy.installPlacement];
		}
	}
	if (f.material) {
		patch.materialId = f.material.value.id;
		patch.defaultMaterial = f.material.value.name;
	}
	for (const key of SAMPLE_MEASUREMENT_KEYS) {
		if (f[key]) sewing[key] = f[key].value;
	}
	if (f.finishedWidthMm || f.finishedHeightMm) {
		const { finishedWidthMm: widthMm, finishedHeightMm: heightMm } = sewing;
		patch.defaultSize = `${widthMm}×${heightMm}mm`;
	}
	if (f.printedText || f.composition || f.iconIds) {
		sewing.sampleReference = {
			...(sewing.sampleReference?.assetKey === analysis.assetKey ? sewing.sampleReference : {}),
			assetKey: analysis.assetKey,
			...(f.printedText ? { printedText: f.printedText.value } : {}),
			...(f.composition ? { composition: f.composition.value } : {}),
			...(f.iconIds ? { iconIds: f.iconIds.value } : {}),
		};
	}
	return patch;
}

const CARE_SAMPLE_TEXT_PATTERN =
	/洗涤说明|最高洗涤温度|不可漂白|干洗|安全类别|执行标准|成分\s*\d+%/;

/** 提取实物案例图 R2 key 中 UUID 前缀后的可读文件名。 */
export function extractSampleAssetFileName(
	assetKey: string | null | undefined,
): string {
	const trimmed = assetKey?.trim();
	if (!trimmed) return "";
	const base = trimmed.split("/").pop() ?? "";
	return base.replace(
		/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i,
		"",
	);
}

/** 识别样片参考内容是否与当前标种明显不符（例如洗水标照片误挂到主唛/码标）。 */
export function detectSampleReferenceMismatch(
	labelKind: LabelKind,
	reference: SampleReference | undefined,
): string | null {
	if (labelKind === "care" || !reference) return null;
	const hasComposition = Boolean(reference.composition?.trim());
	const hasCareIcon = Boolean(
		reference.iconIds?.some((id) => id.startsWith("care_")),
	);
	const hasCareText = Boolean(
		reference.printedText && CARE_SAMPLE_TEXT_PATTERN.test(reference.printedText),
	);
	if (!hasComposition && !hasCareIcon && !hasCareText) return null;
	return `当前实物案例图的识别内容偏向「洗水标」（含成分或洗涤说明），与当前标种「${LABEL_KIND_LABELS[labelKind]}」不符，请更换对应标种的实物图或移除后重新上传。`;
}
