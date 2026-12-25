/**
 * 成衣默认三件套角色：主唛 + 码标 + 洗标。
 * 与缝制产品类型映射（两端缝/单端缝主唛均属「主唛」槽）。
 */

import {
	isCareLabelType,
	isMainLabelType,
	isSizeLabelType,
	type MaterialType,
} from "./catalog";

export type SuiteRole = "main" | "size" | "care";

export const SUITE_ROLE_ORDER: SuiteRole[] = ["main", "size", "care"];

export const SUITE_ROLE_LABELS: Record<SuiteRole, string> = {
	main: "主唛",
	size: "码标",
	care: "洗水标",
};

export function suiteRoleFor(materialType: MaterialType): SuiteRole {
	if (isSizeLabelType(materialType)) return "size";
	if (isCareLabelType(materialType)) return "care";
	if (isMainLabelType(materialType)) return "main";
	return "main";
}

export function preferredMaterialTypeForRole(role: SuiteRole): MaterialType {
	switch (role) {
		case "main":
			return "double_end_main_label";
		case "size":
			return "single_end_size_label";
		case "care":
			return "single_end_care_label";
	}
}

export function materialTypesForRole(role: SuiteRole): MaterialType[] {
	switch (role) {
		case "main":
			return ["double_end_main_label", "single_end_main_label"];
		case "size":
			return ["single_end_size_label"];
		case "care":
			return ["single_end_care_label"];
	}
}
