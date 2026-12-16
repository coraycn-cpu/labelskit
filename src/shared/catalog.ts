/** Shared catalog types — API response shapes for Worker + SPA. */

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

export interface StylePreview {
	brandMark: string;
	subtitle?: string;
	tone: "paper" | "ink" | "linen" | "moss" | "ochre";
}

export interface StyleCard {
	id: string;
	slug: string;
	name: string;
	materialType: MaterialType;
	/** 绑定的材料主数据 id（可空：旧模板仅有 defaultMaterial 文案） */
	materialId?: string | null;
	styleTags: StyleTag[];
	garmentTypes: GarmentType[];
	preview: StylePreview;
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
	kind: "all" | "material" | "suite";
}

export interface CatalogFacetOption {
	id: string;
	label: string;
}

export interface CatalogMeta {
	categories: CatalogCategory[];
	styleTags: CatalogFacetOption[];
	materialTypes: CatalogFacetOption[];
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
		garment: string | null;
	};
}
