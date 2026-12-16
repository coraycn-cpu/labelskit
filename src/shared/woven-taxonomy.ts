/**
 * 织唛四轴 + 标种（指南枚举）。后台只能选用，不可新建第五档。
 */

import type { MaterialType } from "./catalog";

export type LabelKind = "main" | "size" | "care";

export type WovenFoldMethod =
	| "straight_cut"
	| "end_fold"
	| "center_fold"
	| "loop_fold"
	| "manhattan_fold"
	| "m_fold";

export type FixMethod =
	| "double_end_sew"
	| "top_sew"
	| "four_side_sew"
	| "heat_press";

export type InstallPlacement =
	| "back_neck"
	| "side_seam"
	| "hem"
	| "sleeve"
	| "waist";

export const LABEL_KIND_IDS: LabelKind[] = ["main", "size", "care"];

export const LABEL_KIND_LABELS: Record<LabelKind, string> = {
	main: "主唛",
	size: "码标",
	care: "洗水标",
};

export const WOVEN_FOLD_IDS: WovenFoldMethod[] = [
	"straight_cut",
	"end_fold",
	"center_fold",
	"loop_fold",
	"manhattan_fold",
	"m_fold",
];

export const WOVEN_FOLD_LABELS: Record<WovenFoldMethod, string> = {
	straight_cut: "直切",
	end_fold: "端折",
	center_fold: "中心折",
	loop_fold: "环折",
	manhattan_fold: "曼哈顿折",
	m_fold: "M折",
};

export const FIX_METHOD_IDS: FixMethod[] = [
	"double_end_sew",
	"top_sew",
	"four_side_sew",
	"heat_press",
];

export const FIX_METHOD_LABELS: Record<FixMethod, string> = {
	double_end_sew: "两端缝",
	top_sew: "上端缝",
	four_side_sew: "四边缝",
	heat_press: "热压固定",
};

export const INSTALL_PLACEMENT_IDS: InstallPlacement[] = [
	"back_neck",
	"side_seam",
	"hem",
	"sleeve",
	"waist",
];

export const INSTALL_PLACEMENT_LABELS: Record<InstallPlacement, string> = {
	back_neck: "后领标",
	side_seam: "侧缝标",
	hem: "下摆标",
	sleeve: "袖标",
	waist: "腰标",
};

/** 新建主唛缺省四轴（Damask 缎纹在材料种子 id，表单层绑定） */
export const DEFAULT_MAIN_LABEL_TAXONOMY = {
	labelKind: "main" as const,
	wovenFoldMethod: "end_fold" as const,
	fixMethod: "double_end_sew" as const,
	installPlacement: "back_neck" as const,
};

export interface WovenTaxonomyFields {
	labelKind: LabelKind;
	wovenFoldMethod: WovenFoldMethod;
	fixMethod: FixMethod;
	installPlacement: InstallPlacement;
}

export function isLabelKind(value: string): value is LabelKind {
	return (LABEL_KIND_IDS as string[]).includes(value);
}

export function isWovenFoldMethod(value: string): value is WovenFoldMethod {
	return (WOVEN_FOLD_IDS as string[]).includes(value);
}

export function isFixMethod(value: string): value is FixMethod {
	return (FIX_METHOD_IDS as string[]).includes(value);
}

export function isInstallPlacement(value: string): value is InstallPlacement {
	return (INSTALL_PLACEMENT_IDS as string[]).includes(value);
}

/** 旧四类缝法 → 四轴 + 标种 */
export function taxonomyFromLegacyMaterialType(
	materialType: MaterialType,
): WovenTaxonomyFields {
	switch (materialType) {
		case "double_end_main_label":
			return {
				labelKind: "main",
				wovenFoldMethod: "end_fold",
				fixMethod: "double_end_sew",
				installPlacement: "back_neck",
			};
		case "single_end_main_label":
			return {
				labelKind: "main",
				wovenFoldMethod: "end_fold",
				fixMethod: "top_sew",
				installPlacement: "back_neck",
			};
		case "single_end_size_label":
			return {
				labelKind: "size",
				wovenFoldMethod: "straight_cut",
				fixMethod: "top_sew",
				installPlacement: "back_neck",
			};
		case "single_end_care_label":
			return {
				labelKind: "care",
				wovenFoldMethod: "center_fold",
				fixMethod: "top_sew",
				installPlacement: "side_seam",
			};
	}
}

/** 画板 / 参数 schema 仍按 legacy materialType 路由 */
export function legacyMaterialTypeFromTaxonomy(
	t: WovenTaxonomyFields,
): MaterialType {
	if (t.labelKind === "size") return "single_end_size_label";
	if (t.labelKind === "care") return "single_end_care_label";
	if (t.fixMethod === "double_end_sew") return "double_end_main_label";
	return "single_end_main_label";
}

export function resolveLabelKind(
	materialType: MaterialType,
	partial?: { labelKind?: LabelKind },
): LabelKind {
	if (partial?.labelKind) return partial.labelKind;
	return taxonomyFromLegacyMaterialType(materialType).labelKind;
}

export function foldDisplayFromTaxonomy(
	wovenFoldMethod: WovenFoldMethod,
): string {
	return WOVEN_FOLD_LABELS[wovenFoldMethod];
}

/** 直切不显示 Fold Back；中心折用 foldBackMm 表示距顶中线 mm */
export function showsFoldBackMmField(wovenFoldMethod: WovenFoldMethod): boolean {
	return (
		wovenFoldMethod === "end_fold" ||
		wovenFoldMethod === "loop_fold" ||
		wovenFoldMethod === "manhattan_fold" ||
		wovenFoldMethod === "m_fold"
	);
}

export function showsCenterFoldMmField(
	wovenFoldMethod: WovenFoldMethod,
): boolean {
	return wovenFoldMethod === "center_fold";
}

export function formatWovenSpecSummary(
	materialDisplay: string,
	t: WovenTaxonomyFields,
): string {
	const mat = materialDisplay.trim() || "（未选材质）";
	return [
		mat,
		WOVEN_FOLD_LABELS[t.wovenFoldMethod],
		FIX_METHOD_LABELS[t.fixMethod],
		INSTALL_PLACEMENT_LABELS[t.installPlacement],
	].join(" · ");
}

export interface TemplateTaxonomySlice {
	labelKind?: LabelKind;
	wovenFoldMethod?: WovenFoldMethod;
	fixMethod?: FixMethod;
	installPlacement?: InstallPlacement;
}

export function mergeTaxonomy(
	materialType: MaterialType,
	slice: TemplateTaxonomySlice = {},
): WovenTaxonomyFields {
	const base = taxonomyFromLegacyMaterialType(materialType);
	return {
		labelKind: slice.labelKind ?? base.labelKind,
		wovenFoldMethod: slice.wovenFoldMethod ?? base.wovenFoldMethod,
		fixMethod: slice.fixMethod ?? base.fixMethod,
		installPlacement: slice.installPlacement ?? base.installPlacement,
	};
}

export function taxonomyPublishErrors(
	t: WovenTaxonomyFields,
	materialId: string | null,
	defaultMaterial: string,
): string[] {
	const errors: string[] = [];
	if (!isLabelKind(t.labelKind)) errors.push("须选择标种");
	if (!isWovenFoldMethod(t.wovenFoldMethod)) errors.push("须选择折叠方式");
	if (!isFixMethod(t.fixMethod)) errors.push("须选择固定方式");
	if (!isInstallPlacement(t.installPlacement)) errors.push("须选择安装位置");
	if (!materialId && !defaultMaterial.trim()) {
		errors.push("须绑定材料主数据或填写默认材料名称");
	}
	return errors;
}

/** 标准材质种子 slug（材料菜单） */
export const STANDARD_WOVEN_MATERIAL_SEEDS = [
	{
		id: "mat-damask-woven",
		slug: "damask-woven",
		name: "Damask缎纹织唛",
		description: "缎纹织唛，品牌主唛常用；柔软贴肤、细节清晰",
		composition: "100% Polyester Damask",
	},
	{
		id: "mat-cotton-label",
		slug: "cotton-label",
		name: "棉质标签",
		description: "棉质底布标签，自然质感",
		composition: "100% Cotton",
	},
	{
		id: "mat-satin-label",
		slug: "satin-label",
		name: "缎面标签",
		description: "缎面窄幅/印标带材",
		composition: "100% Polyester Satin",
	},
	{
		id: "mat-recycled-poly",
		slug: "recycled-polyester-label",
		name: "再生聚酯标签",
		description: "再生聚酯织唛/标签底布",
		composition: "Recycled Polyester",
	},
] as const;