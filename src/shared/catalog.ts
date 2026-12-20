/** Shared catalog types — API response shapes for Worker + SPA. */

import type { SampleReference } from "./sample-analysis";
import type { TemplateSewingSpecValues } from "./sewing-spec";
import { resolveLabelKind, type WovenTaxonomyFields } from "./woven-taxonomy";

/**
 * 前期四类缝制产品类型（代码定义；后台可改名称/定义，不可新建）。
 * 对齐 business-flow-checklist：两端缝主唛、单端缝主唛、单端缝码标、单端缝洗水标。
 * 注：字段名仍为 materialType（历史命名）；语义 = 产品类型，≠ 材料主数据。
 */
export type MaterialType =
	| "double_end_main_label"
	| "single_end_main_label"
	| "single_end_size_label"
	| "single_end_care_label";

/** 旧版 ID（种子/D1 迁移用） */
export type LegacyMaterialType =
	| "main_label"
	| "size_label"
	| "care_label"
	| "hangtag"
	| MaterialType;

export const PRODUCT_TYPE_IDS: MaterialType[] = [
	"double_end_main_label",
	"single_end_main_label",
	"single_end_size_label",
	"single_end_care_label",
];

export const PRODUCT_TYPE_LABELS: Record<MaterialType, string> = {
	double_end_main_label: "两端缝主唛",
	single_end_main_label: "单端缝主唛",
	single_end_size_label: "单端缝码标",
	single_end_care_label: "单端缝洗水标",
};

export function isProductTypeId(value: string): value is MaterialType {
	return (PRODUCT_TYPE_IDS as string[]).includes(value);
}

/**
 * 将历史 material_type 映射到四类缝制类型。
 * hangtag 不在 MVP 四类内 → 回落单端缝主唛（占位兼容，避免炸库）。
 */
export function migrateLegacyMaterialType(
	raw: string | null | undefined,
): MaterialType {
	switch (raw) {
		case "double_end_main_label":
		case "single_end_main_label":
		case "single_end_size_label":
		case "single_end_care_label":
			return raw;
		case "main_label":
			return "double_end_main_label";
		case "size_label":
			return "single_end_size_label";
		case "care_label":
			return "single_end_care_label";
		case "hangtag":
			return "single_end_main_label";
		default:
			return "double_end_main_label";
	}
}

export function isMainLabelType(t: MaterialType): boolean {
	return t === "double_end_main_label" || t === "single_end_main_label";
}

export function isSizeLabelType(t: MaterialType): boolean {
	return t === "single_end_size_label";
}

export function isCareLabelType(t: MaterialType): boolean {
	return t === "single_end_care_label";
}

export function isMainLabelKind(
	materialType: MaterialType,
	spec?: Pick<TemplateSewingSpecValues, "labelKind">,
): boolean {
	return resolveLabelKind(materialType, spec) === "main";
}

export function isSizeLabelKind(
	materialType: MaterialType,
	spec?: Pick<TemplateSewingSpecValues, "labelKind">,
): boolean {
	return resolveLabelKind(materialType, spec) === "size";
}

export function isCareLabelKind(
	materialType: MaterialType,
	spec?: Pick<TemplateSewingSpecValues, "labelKind">,
): boolean {
	return resolveLabelKind(materialType, spec) === "care";
}

export type StyleTag =
	| "minimal"
	| "street"
	| "vintage"
	| "sport"
	| "natural";

export type GarmentType =
	| "tee"
	| "hoodie"
	| "shirt"
	| "jacket"
	| "pants"
	| "dress"
	| "skirt"
	| "bag";

export const STYLE_TAG_OPTIONS: { id: StyleTag; label: string }[] = [
	{ id: "minimal", label: "极简" },
	{ id: "street", label: "街头" },
	{ id: "vintage", label: "复古" },
	{ id: "sport", label: "运动" },
	{ id: "natural", label: "自然" },
];

export const GARMENT_TYPE_OPTIONS: { id: GarmentType; label: string }[] = [
	{ id: "tee", label: "T 恤" },
	{ id: "hoodie", label: "卫衣" },
	{ id: "shirt", label: "衬衫" },
	{ id: "jacket", label: "夹克" },
	{ id: "pants", label: "长裤" },
	{ id: "dress", label: "连衣裙" },
	{ id: "skirt", label: "半裙" },
	{ id: "bag", label: "包袋" },
];

export interface StylePreview {
	brandMark: string;
	subtitle?: string;
	tone: "paper" | "ink" | "linen" | "moss" | "ochre";
}

/** 空白标预览设计稿标面（成分/护理/品牌展示）；非客户已填内容。 */
export interface StyleFacePreview {
	logoText: string;
	subtitle?: string;
	sizeLabel?: string;
	composition?: string;
	careTextZh?: string;
	careSymbols?: string[];
}

export interface StyleCard {
	id: string;
	slug: string;
	name: string;
	materialType: MaterialType;
	/** 织唛四轴 + 标种（筛选/展示） */
	wovenTaxonomy: WovenTaxonomyFields;
	/** 绑定的材料主数据 id（可空：旧模板仅有 defaultMaterial 文案） */
	materialId?: string | null;
	styleTags: StyleTag[];
	garmentTypes: GarmentType[];
	preview: StylePreview;
	/** 解析后的标面预览；样式库与建项画布默认展示用 */
	facePreview: StyleFacePreview;
	/** 样片核对原始字段；建项写入 companyPreset，不写入客户字段 */
	sampleReference?: SampleReference;
	defaultMaterial: string;
	defaultSize: string;
	defaultFold: string;
	defaultSewPlacement: string;
	moq: number;
	/** Reference unit price in USD cents */
	referencePriceCents: number;
	supportsSuite: boolean;
	suiteMaterials?: MaterialType[];
	isPlaceholder?: boolean;
	/** 空白标实物案例图（R2 asset key） */
	physicalCaseAssetKey?: string | null;
	status: "published" | "draft";
}

export interface SuiteCard {
	id: string;
	slug: string;
	name: string;
	styleTags: StyleTag[];
	garmentTypes: GarmentType[];
	preview: StylePreview;
	materials: MaterialType[];
	moq: number;
	referencePriceLabel: string;
	referencePriceCents: number;
	status: "published" | "draft";
}

export interface CatalogCategory {
	id: string;
	label: string;
	materialType?: MaterialType;
	labelKind?: import("./woven-taxonomy").LabelKind;
	kind: "all" | "material" | "label_kind" | "suite";
}

export interface CatalogFacetOption {
	id: string;
	label: string;
}

export interface CatalogMeta {
	categories: CatalogCategory[];
	styleTags: CatalogFacetOption[];
	/** @deprecated 前台改用 labelKinds；保留兼容旧链接 materialType= */
	materialTypes: CatalogFacetOption[];
	labelKinds: CatalogFacetOption[];
	foldMethods: CatalogFacetOption[];
	fixMethods: CatalogFacetOption[];
	installPlacements: CatalogFacetOption[];
	garmentTypes: CatalogFacetOption[];
	mvpMaterials: MaterialType[];
}

export interface CatalogListResponse {
	styles: StyleCard[];
	suites: SuiteCard[];
	meta: CatalogMeta;
	filters: {
		category: string;
		style: string | null;
		materialType: string | null;
		labelKind: string | null;
		foldMethod: string | null;
		fixMethod: string | null;
		installPlacement: string | null;
		materialId: string | null;
		garment: string | null;
	};
}
