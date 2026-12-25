/**
 * 产品类型 / 实物参考上的工厂规格形态。
 * 对齐 checklist：成品尺寸、Fold Back / Size Pip / Seam Allowance、车缝位置、示意图/实物参考位。
 */

import type { MaterialType } from "./catalog";
import type { SampleReference } from "./sample-analysis";
import {
	foldDisplayFromTaxonomy,
	legacyMaterialTypeFromTaxonomy,
	mergeTaxonomy,
	showsCenterFoldMmField,
	showsFoldBackMmField,
	type FixMethod,
	type InstallPlacement,
	type LabelKind,
	type WovenFoldMethod,
	type WovenTaxonomyFields,
} from "./woven-taxonomy";

/** 折/缝分段键（按类型选用） */
export type SewingSegmentKey = "foldBackMm" | "sizePipMm" | "seamAllowanceMm";

export interface SewingSegmentDef {
	key: SewingSegmentKey;
	label: string;
	/** 典型值文案，如「每侧 6mm」 */
	typicalValues: string;
	remark?: string;
}

export interface DiagramSlotDef {
	key: string;
	label: string;
	/** required | optional | none */
	imageRule: "required" | "optional" | "none";
	remark?: string;
}

/** 类型级规格形态（代码默认；后台可改文案/典型值，不可新建类型） */
export interface ProductSewingShape {
	/** 成品宽高范围 */
	finishedWidthMm: { min: number; max: number; typical?: string };
	finishedHeightMm: { min: number; max: number; typical?: string };
	/** 本类型启用的折/缝分段 */
	segments: SewingSegmentDef[];
	/** 车缝位置可选档 */
	sewPlacementOptions: { value: string; label: string }[];
	/** 示意图 / 实物参考位 */
	diagramSlots: DiagramSlotDef[];
}

/** 实物参考（模板）上填入的具体规格数值 */
export interface TemplateSewingSpecValues {
	/** 标种 */
	labelKind?: LabelKind;
	/** 折叠方式（指南六档） */
	wovenFoldMethod?: WovenFoldMethod;
	/** 固定方式（指南四档） */
	fixMethod?: FixMethod;
	/** 成衣安装位置（指南五档） */
	installPlacement?: InstallPlacement;
	finishedWidthMm: number;
	finishedHeightMm: number;
	/** 两端折回（主唛常见） */
	foldBackMm?: number;
	/** 码标 Size Pip 可见高 */
	sizePipMm?: number;
	/** 顶缝/缝份 */
	seamAllowanceMm?: number;
	sewPlacement: string;
	/** 尺寸档下拉选项（轻量编辑用） */
	sizePresets?: { label: string; widthMm: number; heightMm: number }[];
	/** 示意图 / 实物参考 R2 keys，按 diagramSlots.key */
	diagramAssetKeys?: Record<string, string>;
	/** 运营参考，不用作客户画布内容或工厂稿。 */
	sampleReference?: SampleReference;
	/** 已在前台发布过的图片，已有项目可以继续引用。 */
	publicSampleAssetKeys?: string[];
}

export const SEWING_SHAPES: Record<MaterialType, ProductSewingShape> = {
	double_end_main_label: {
		finishedWidthMm: { min: 12, max: 90, typical: "45–65（后领横标）" },
		finishedHeightMm: { min: 10, max: 80, typical: "15–25" },
		segments: [
			{
				key: "foldBackMm",
				label: "两端折回 (mm)",
				typicalValues: "每侧 5–10 mm",
				remark: "两端夹缝；两侧折回对称",
			},
			{
				key: "seamAllowanceMm",
				label: "缝份 / 夹缝余量",
				typicalValues: "≥6–8 mm 可用夹缝宽",
			},
		],
		sewPlacementOptions: [
			{ value: "后领中间 · 两端夹缝", label: "后领中间 · 两端夹缝" },
			{ value: "后领偏左 · 两端夹缝", label: "后领偏左 · 两端夹缝" },
			{ value: "后领偏右 · 两端夹缝", label: "后领偏右 · 两端夹缝" },
		],
		diagramSlots: [
			{
				key: "specDiagram",
				label: "规格线稿示意图",
				imageRule: "optional",
				remark: "红线/箭头级标注",
			},
			{
				key: "physicalReference",
				label: "实物参考图",
				imageRule: "optional",
			},
			{
				key: "garmentSewReference",
				label: "成衣实缝参考图",
				imageRule: "optional",
			},
		],
	},
	single_end_main_label: {
		finishedWidthMm: { min: 12, max: 90, typical: "35–60" },
		finishedHeightMm: { min: 12, max: 100, typical: "18–40" },
		segments: [
			{
				key: "foldBackMm",
				label: "单端折回 (mm)",
				typicalValues: "顶/底一侧 5–10 mm",
				remark: "单端缝；仅一侧折回",
			},
			{
				key: "seamAllowanceMm",
				label: "缝份",
				typicalValues: "2–3 mm 留白；夹缝按工艺",
			},
		],
		sewPlacementOptions: [
			{ value: "后领中间 · 上边车缝", label: "后领中间 · 上边车缝" },
			{ value: "后领 · 对折夹缝", label: "后领 · 对折夹缝" },
			{ value: "后领偏左 · 上边车缝", label: "后领偏左 · 上边车缝" },
		],
		diagramSlots: [
			{
				key: "specDiagram",
				label: "规格线稿示意图",
				imageRule: "optional",
			},
			{
				key: "physicalReference",
				label: "实物参考图",
				imageRule: "optional",
			},
			{
				key: "garmentSewReference",
				label: "成衣实缝参考图",
				imageRule: "optional",
			},
		],
	},
	single_end_size_label: {
		finishedWidthMm: { min: 10, max: 20, typical: "10–20" },
		finishedHeightMm: { min: 15, max: 40, typical: "15–40" },
		segments: [
			{
				key: "sizePipMm",
				label: "Size Pip（可见高）",
				typicalValues: "可见区高 + 顶缝折",
				remark: "码标常见 Size Pip 形态",
			},
			{
				key: "foldBackMm",
				label: "顶缝折回",
				typicalValues: "5–8 mm",
			},
			{
				key: "seamAllowanceMm",
				label: "缝份",
				typicalValues: "2–3 mm",
			},
		],
		sewPlacementOptions: [
			{
				value: "后领 · 上边车缝 / 与主唛叠缝",
				label: "后领 · 与主唛叠缝",
			},
			{ value: "后领偏左 · 上边车缝", label: "后领偏左 · 上边车缝" },
		],
		diagramSlots: [
			{
				key: "specDiagram",
				label: "规格线稿示意图",
				imageRule: "optional",
			},
			{
				key: "physicalReference",
				label: "实物参考图",
				imageRule: "optional",
			},
			{
				key: "garmentSewReference",
				label: "成衣实缝参考图",
				imageRule: "optional",
			},
		],
	},
	single_end_care_label: {
		finishedWidthMm: { min: 18, max: 50, typical: "18–25" },
		finishedHeightMm: { min: 30, max: 120, typical: "对折外露 40–80；可随信息变高" },
		segments: [
			{
				key: "seamAllowanceMm",
				label: "Seam Allowance（顶缝）",
				typicalValues: "顶缝折入余量",
				remark: "洗标顶 Seam Allowance；高度可随信息变",
			},
			{
				key: "foldBackMm",
				label: "折位余量",
				typicalValues: "中折约 2× 可视 + 工艺余量",
			},
		],
		sewPlacementOptions: [
			{ value: "侧缝 · 上边车缝", label: "侧缝 · 上边车缝" },
			{ value: "侧缝 · 折入侧缝", label: "侧缝 · 折入侧缝" },
			{ value: "下摆内侧", label: "下摆内侧" },
		],
		diagramSlots: [
			{
				key: "specDiagram",
				label: "规格线稿示意图",
				imageRule: "optional",
			},
			{
				key: "physicalReference",
				label: "实物参考图",
				imageRule: "optional",
			},
			{
				key: "garmentSewReference",
				label: "成衣实缝参考图",
				imageRule: "optional",
			},
			{
				key: "layoutZones",
				label: "版式分区参考（符号/成分/说明）",
				imageRule: "optional",
				remark: "洗标分区固定，客户只填内容",
			},
		],
	},
};

export function sewingShapeFor(materialType: MaterialType): ProductSewingShape {
	return SEWING_SHAPES[materialType];
}

export type BlankLabelMillimeterField = {
	key: "foldBackMm" | "sizePipMm" | "seamAllowanceMm";
	label: string;
};

/** 解析尺寸文案（如 "50×18mm" / "50 x 18"）为毫米宽高。 */
export function parseSizeLabelMm(
	label: string | null | undefined,
): { widthMm: number; heightMm: number } | null {
	if (!label) return null;
	const match = label.match(/(\d+(?:\.\d+)?)\s*[×x]\s*(\d+(?:\.\d+)?)/i);
	if (!match) return null;
	const widthMm = Number(match[1]);
	const heightMm = Number(match[2]);
	if (!Number.isFinite(widthMm) || !Number.isFinite(heightMm) || widthMm <= 0 || heightMm <= 0) {
		return null;
	}
	return { widthMm, heightMm };
}

/** 后台空白标按标种和折法显示的毫米参数。 */
export function blankLabelAdminMillimeterFields(
	labelKind: LabelKind,
	fold: WovenFoldMethod,
): BlankLabelMillimeterField[] {
	const fields: BlankLabelMillimeterField[] = [];
	if (labelKind === "size") {
		fields.push({ key: "sizePipMm", label: "Size Pip（可见高 mm）" });
		fields.push({ key: "foldBackMm", label: "顶缝折回 (mm)" });
	} else if (showsCenterFoldMmField(fold)) {
		fields.push({ key: "foldBackMm", label: "中心折位置 (mm，距顶)" });
	} else if (showsFoldBackMmField(fold)) {
		fields.push({
			key: "foldBackMm",
			label: "折位余量 (mm)",
		});
	}
	fields.push({
		key: "seamAllowanceMm",
		label: labelKind === "care" ? "顶缝余量 (mm)" : "缝份 (mm)",
	});
	return fields;
}

export function blankLabelSizeConstraints(
	materialType: MaterialType,
	sewing: TemplateSewingSpecValues,
): {
	presets: NonNullable<TemplateSewingSpecValues["sizePresets"]>;
	bounds: {
		minWidthMm: number;
		maxWidthMm: number;
		minHeightMm: number;
		maxHeightMm: number;
	};
} {
	const shape = SEWING_SHAPES[materialType];
	const base = {
		label: `${sewing.finishedWidthMm}×${sewing.finishedHeightMm}`,
		widthMm: sewing.finishedWidthMm,
		heightMm: sewing.finishedHeightMm,
	};
	const presets =
		sewing.sizePresets && sewing.sizePresets.length > 0
			? sewing.sizePresets
			: [base];
	const widths = presets.map((p) => p.widthMm);
	const heights = presets.map((p) => p.heightMm);
	return {
		presets,
		bounds: {
			minWidthMm: Math.max(shape.finishedWidthMm.min, Math.min(...widths)),
			maxWidthMm: Math.min(shape.finishedWidthMm.max, Math.max(...widths)),
			minHeightMm: Math.max(shape.finishedHeightMm.min, Math.min(...heights)),
			maxHeightMm: Math.min(shape.finishedHeightMm.max, Math.max(...heights)),
		},
	};
}

export function resolveWovenTaxonomyFromSpec(
	materialType: MaterialType,
	spec: TemplateSewingSpecValues,
): WovenTaxonomyFields {
	return mergeTaxonomy(materialType, spec);
}

export function normalizeTemplateSewingSpec(
	materialType: MaterialType,
	parsed: Partial<TemplateSewingSpecValues>,
	row?: { defaultSize?: string; defaultSewPlacement: string },
): TemplateSewingSpecValues {
	const fallback = defaultTemplateSewingSpec(materialType);
	const parsedDefaultSize = parseSizeLabelMm(row?.defaultSize);
	const merged: TemplateSewingSpecValues = {
		...fallback,
		...parsed,
		finishedWidthMm:
			parsed.finishedWidthMm ||
			parsedDefaultSize?.widthMm ||
			fallback.finishedWidthMm,
		finishedHeightMm:
			parsed.finishedHeightMm ||
			parsedDefaultSize?.heightMm ||
			fallback.finishedHeightMm,
		sewPlacement:
			parsed.sewPlacement ||
			row?.defaultSewPlacement ||
			fallback.sewPlacement,
	};
	const taxonomy = mergeTaxonomy(materialType, merged);
	merged.labelKind = taxonomy.labelKind;
	merged.wovenFoldMethod = taxonomy.wovenFoldMethod;
	merged.fixMethod = taxonomy.fixMethod;
	merged.installPlacement = taxonomy.installPlacement;
	return merged;
}

/** 按当前标种、折法与固定方式返回推荐尺寸与折缝余量，不覆盖用户的工艺轴选择。 */
export function recommendedDimensionsForTaxonomy(
	taxonomy: WovenTaxonomyFields,
): Pick<
	TemplateSewingSpecValues,
	| "finishedWidthMm"
	| "finishedHeightMm"
	| "foldBackMm"
	| "sizePipMm"
	| "seamAllowanceMm"
> {
	if (taxonomy.labelKind === "size") {
		return {
			finishedWidthMm: 15,
			finishedHeightMm: 25,
			sizePipMm: 18,
			foldBackMm: 6,
			seamAllowanceMm: 3,
		};
	}
	if (taxonomy.labelKind === "care") {
		return {
			finishedWidthMm: 22,
			finishedHeightMm: 60,
			foldBackMm: taxonomy.wovenFoldMethod === "straight_cut" ? 0 : 10,
			sizePipMm: undefined,
			seamAllowanceMm: 8,
		};
	}
	if (taxonomy.fixMethod === "double_end_sew") {
		return {
			finishedWidthMm: 50,
			finishedHeightMm: 18,
			foldBackMm: taxonomy.wovenFoldMethod === "straight_cut" ? 0 : 6,
			sizePipMm: undefined,
			seamAllowanceMm: 6,
		};
	}
	return {
		finishedWidthMm: 45,
		finishedHeightMm: 22,
		foldBackMm: taxonomy.wovenFoldMethod === "straight_cut" ? 0 : 6,
		sizePipMm: undefined,
		seamAllowanceMm: 3,
	};
}

export function syncMaterialTypeFromTaxonomy(
	taxonomy: WovenTaxonomyFields,
): MaterialType {
	return legacyMaterialTypeFromTaxonomy(taxonomy);
}

export function defaultFoldLabelForTaxonomy(
	taxonomy: WovenTaxonomyFields,
): string {
	return foldDisplayFromTaxonomy(taxonomy.wovenFoldMethod);
}

export function defaultTemplateSewingSpec(
	materialType: MaterialType,
): TemplateSewingSpecValues {
	const shape = SEWING_SHAPES[materialType];
	const taxonomy = mergeTaxonomy(materialType, {});
	const base: TemplateSewingSpecValues = {
		...taxonomy,
		finishedWidthMm: shape.finishedWidthMm.min + 2,
		finishedHeightMm: Math.round(
			(shape.finishedHeightMm.min + shape.finishedHeightMm.max) / 2,
		),
		sewPlacement: shape.sewPlacementOptions[0]?.value ?? "",
		seamAllowanceMm: 3,
	};
	switch (materialType) {
		case "double_end_main_label":
			return {
				...base,
				finishedWidthMm: 50,
				finishedHeightMm: 18,
				foldBackMm: 6,
				seamAllowanceMm: 6,
				sizePresets: [{ label: "50×18", widthMm: 50, heightMm: 18 }],
			};
		case "single_end_main_label":
			return {
				...base,
				finishedWidthMm: 45,
				finishedHeightMm: 22,
				foldBackMm: 6,
				seamAllowanceMm: 3,
				sizePresets: [{ label: "45×22", widthMm: 45, heightMm: 22 }],
			};
		case "single_end_size_label":
			return {
				...base,
				finishedWidthMm: 15,
				finishedHeightMm: 25,
				sizePipMm: 18,
				foldBackMm: 6,
				seamAllowanceMm: 3,
				sizePresets: [{ label: "15×25", widthMm: 15, heightMm: 25 }],
			};
		case "single_end_care_label":
			return {
				...base,
				finishedWidthMm: 22,
				finishedHeightMm: 60,
				foldBackMm: 10,
				seamAllowanceMm: 8,
				sizePresets: [{ label: "22×60", widthMm: 22, heightMm: 60 }],
			};
	}
}
