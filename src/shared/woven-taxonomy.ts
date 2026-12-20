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
	| "bottom_sew"
	| "left_end_sew"
	| "right_end_sew"
	| "four_side_sew"
	| "heat_press";

/** 标面车缝边。两端缝画左右两条，热压不画缝线。 */
export type SewGuideEdge =
	| "top"
	| "bottom"
	| "left"
	| "right"
	| "both_ends"
	| "four"
	| "none";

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
	"bottom_sew",
	"left_end_sew",
	"right_end_sew",
	"four_side_sew",
	"heat_press",
];

export const FIX_METHOD_LABELS: Record<FixMethod, string> = {
	double_end_sew: "两端缝",
	top_sew: "上端缝",
	bottom_sew: "下端缝",
	left_end_sew: "左端缝",
	right_end_sew: "右端缝",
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

/** 折叠 → 推荐固定（工厂常见组合，仅后台套色/提示，不拦发布） */
export const RECOMMENDED_FIX_BY_FOLD: Record<
	WovenFoldMethod,
	readonly FixMethod[]
> = {
	straight_cut: [
		"top_sew",
		"bottom_sew",
		"left_end_sew",
		"right_end_sew",
		"four_side_sew",
		"heat_press",
	],
	end_fold: ["double_end_sew", "top_sew", "left_end_sew", "right_end_sew"],
	center_fold: ["top_sew", "left_end_sew", "right_end_sew"],
	loop_fold: ["double_end_sew", "top_sew", "left_end_sew", "right_end_sew"],
	manhattan_fold: ["double_end_sew", "top_sew", "left_end_sew", "right_end_sew"],
	m_fold: ["top_sew", "left_end_sew", "right_end_sew"],
};

/** 次常见但仍可接受（如端折 + 热压），不比「不常见」项更灰 */
export const WEAK_RECOMMENDED_FIX_BY_FOLD: Partial<
	Record<WovenFoldMethod, readonly FixMethod[]>
> = {
	end_fold: ["heat_press"],
};

/** 标种 → 常见安装位置（软提示，不拦保存） */
export const RECOMMENDED_INSTALL_BY_LABEL_KIND: Partial<
	Record<LabelKind, InstallPlacement>
> = {
	main: "back_neck",
	care: "side_seam",
};

export function recommendedFixMethodsForFold(
	fold: WovenFoldMethod,
): FixMethod[] {
	return [...RECOMMENDED_FIX_BY_FOLD[fold]];
}

export function isRecommendedFix(
	fold: WovenFoldMethod,
	fix: FixMethod,
): boolean {
	return RECOMMENDED_FIX_BY_FOLD[fold].includes(fix);
}

export function isWeakRecommendedFix(
	fold: WovenFoldMethod,
	fix: FixMethod,
): boolean {
	return WEAK_RECOMMENDED_FIX_BY_FOLD[fold]?.includes(fix) ?? false;
}

export function foldFixPairHint(
	fold: WovenFoldMethod,
	fix: FixMethod,
): string | null {
	if (isRecommendedFix(fold, fix)) return null;
	if (isWeakRecommendedFix(fold, fix)) {
		return "较少见的固定搭配，请与工厂确认工艺。";
	}
	const rec = recommendedFixMethodsForFold(fold)
		.map((id) => FIX_METHOD_LABELS[id])
		.join("、");
	return `不常见的固定搭配；${WOVEN_FOLD_LABELS[fold]} 更常见为：${rec}。仍可保存发布。`;
}

export function installPlacementHint(
	labelKind: LabelKind,
	placement: InstallPlacement,
): string | null {
	const typical = RECOMMENDED_INSTALL_BY_LABEL_KIND[labelKind];
	if (!typical || placement === typical) return null;
	return `${LABEL_KIND_LABELS[labelKind]} 常见为「${INSTALL_PLACEMENT_LABELS[typical]}」，当前选择仍可保存。`;
}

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

export function sewGuideEdgeForFix(fix: FixMethod): SewGuideEdge {
	switch (fix) {
		case "double_end_sew":
			return "both_ends";
		case "bottom_sew":
			return "bottom";
		case "left_end_sew":
			return "left";
		case "right_end_sew":
			return "right";
		case "four_side_sew":
			return "four";
		case "heat_press":
			return "none";
		default:
			return "top";
	}
}

export function sewEdgeLabelForFix(fix: FixMethod): string {
	switch (fix) {
		case "double_end_sew":
			return "两端夹缝边";
		case "bottom_sew":
			return "下缘车缝";
		case "left_end_sew":
			return "左端车缝";
		case "right_end_sew":
			return "右端车缝";
		case "four_side_sew":
			return "四边车缝";
		case "heat_press":
			return "热压固定";
		default:
			return "上缘车缝";
	}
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