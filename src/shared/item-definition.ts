/**
 * 一件成品 = 公司预设（参数 + 公司参考图）+ 客户提供的内容。
 * 画布预览可用公司预设占位；提交/锁定须客户侧必填齐。
 */

import { isCareLabelType } from "./catalog";
import type { DesignItemParams, DesignItemRecord } from "./design";
import { washLabelCompositionProvided, type ItemContent } from "./item-content";
import { findParamImage } from "./param-images";
import type { ProductTypeSpec } from "./product-types";
import { getCodeProductTypeSpec } from "./product-types";
import { withParamDefaults } from "./item-params";

export type DefinitionSide = "company" | "customer";

export interface DefinitionGap {
	side: DefinitionSide;
	code: string;
	label: string;
}

export type CustomerContentField =
	| "logoText"
	| "brandName"
	| "composition"
	| "sizeLabel"
	| "careSymbols"
	| "logoGraphic"
	| "logoIcon"
	| "smallLogo";

const LOGO_PARAM_KEYS = ["logoGraphic", "logoIcon", "smallLogo"] as const;

export function effectiveContentText(
	content: ItemContent,
	field: keyof Pick<
		ItemContent,
		| "logoText"
		| "brandName"
		| "composition"
		| "careTextZh"
		| "sizeLabel"
		| "logoNote"
	>,
): string {
	const own = content[field];
	if (typeof own === "string" && own.trim()) return own.trim();
	if (field === "composition" && content.careCompositionEntered === true) return "";
	if (field === "careTextZh" && content.careEditedFields?.includes(field)) return "";
	const preset = content.companyPresetContent?.[field];
	return typeof preset === "string" ? preset.trim() : "";
}

export function effectiveCareSymbols(content: ItemContent): string[] {
	const own = content.careSymbols;
	if (Array.isArray(own) && own.length > 0) return own;
	if (content.careEditedFields?.includes("careSymbols")) return [];
	const preset = content.companyPresetContent?.careSymbols;
	return Array.isArray(preset) ? preset : [];
}

export function customerProvidedText(
	content: ItemContent,
	field: keyof Pick<
		ItemContent,
		"logoText" | "brandName" | "composition" | "careTextZh" | "sizeLabel"
	>,
): boolean {
	return Boolean(content[field]?.trim());
}

export function customerProvidedCareSymbols(content: ItemContent): boolean {
	return Array.isArray(content.careSymbols) && content.careSymbols.length > 0;
}

export function itemNeedsWashLabelComposition(
	item: Pick<DesignItemRecord, "materialType" | "content">,
): boolean {
	return isCareLabelType(item.materialType) && !washLabelCompositionProvided(item.content);
}

export function requiredLogoImageParamKeys(
	spec: ProductTypeSpec,
): string[] {
	return spec.params
		.filter(
			(p) =>
				p.imageRule === "required" &&
				LOGO_PARAM_KEYS.includes(
					p.key as (typeof LOGO_PARAM_KEYS)[number],
				),
		)
		.map((p) => p.key);
}

/** 画布 Logo 图元素对应的上传参数键（必传优先，否则第一个可传 Logo 项）。 */
export function primaryLogoImageParamKey(
	spec: ProductTypeSpec,
): string | undefined {
	const required = requiredLogoImageParamKeys(spec);
	if (required[0]) return required[0];
	for (const key of LOGO_PARAM_KEYS) {
		const p = spec.params.find((x) => x.key === key);
		if (p && p.imageRule !== "none") return p.key;
	}
	return undefined;
}

export function hasUploadedLogoImage(
	content: ItemContent,
	spec: ProductTypeSpec,
): boolean {
	if (content.dismissedCanvasElementKeys?.includes("logoImage")) return false;
	const key = primaryLogoImageParamKey(spec);
	return Boolean(key && findParamImage(content, key));
}

export function customerProvidedLogoImage(
	content: ItemContent,
	spec: ProductTypeSpec,
): boolean {
	if (content.dismissedCanvasElementKeys?.includes("logoImage")) return false;
	const keys = requiredLogoImageParamKeys(spec);
	if (keys.length === 0) return true;
	return keys.every((key) => Boolean(findParamImage(content, key)));
}

function companyPresetGaps(params: DesignItemParams): DefinitionGap[] {
	const p = withParamDefaults(params);
	const gaps: DefinitionGap[] = [];
	if (!p.material?.trim()) {
		gaps.push({ side: "company", code: "material", label: "材质预设" });
	}
	if (p.finishedWidthMm < 1 || p.finishedHeightMm < 1) {
		gaps.push({ side: "company", code: "dimensions", label: "成品尺寸" });
	}
	if (!p.foldMethod?.trim()) {
		gaps.push({ side: "company", code: "fold", label: "折法" });
	}
	if (!p.process?.trim()) {
		gaps.push({ side: "company", code: "process", label: "工艺" });
	}
	if (!p.sewPlacement?.trim()) {
		gaps.push({ side: "company", code: "sew", label: "车缝位" });
	}
	return gaps;
}

function canvasCoreSlotDismissed(
	content: ItemContent,
	key: string,
): boolean {
	return (content.dismissedCanvasElementKeys ?? []).includes(key);
}

function customerContentGaps(
	params: DesignItemParams,
	content: ItemContent,
	spec: ProductTypeSpec,
): DefinitionGap[] {
	const gaps: DefinitionGap[] = [];
	const mt = params.materialType;

	const isMainLabel =
		mt === "double_end_main_label" || mt === "single_end_main_label";
	const hasLogoImage = isMainLabel
		? hasUploadedLogoImage(content, spec)
		: customerProvidedLogoImage(content, spec);
	const hasLogoText = customerProvidedText(content, "logoText");

	if (!isMainLabel && !hasLogoImage) {
		const firstKey = requiredLogoImageParamKeys(spec)[0];
		const label =
			spec.params.find((p) => p.key === firstKey)?.label ?? "Logo 图";
		gaps.push({
			side: "customer",
			code: "logo_image",
			label,
		});
	}

	switch (mt) {
		case "double_end_main_label":
		case "single_end_main_label":
			if (!hasLogoText && !hasLogoImage) {
				gaps.push({
					side: "customer",
					code: "logo_text",
					label: "Logo 文字或图形标",
				});
			}
			break;
		case "single_end_care_label":
			if (!washLabelCompositionProvided(content)) {
				gaps.push({
					side: "customer",
					code: "composition",
					label: "纤维成分文案",
				});
			}
			if (
				!canvasCoreSlotDismissed(content, "careSymbols") &&
				!customerProvidedCareSymbols(content)
			) {
				gaps.push({
					side: "customer",
					code: "care_symbols",
					label: "维护符号组",
				});
			}
			break;
		case "single_end_size_label":
			if (!effectiveContentText(content, "sizeLabel")) {
				gaps.push({
					side: "customer",
					code: "size_label",
					label: "尺码值",
				});
			}
			break;
		default:
			break;
	}

	return gaps;
}

export function listItemDefinitionGaps(
	params: DesignItemParams,
	content: ItemContent,
	spec?: ProductTypeSpec,
): DefinitionGap[] {
	const s = spec ?? getCodeProductTypeSpec(params.materialType);
	return [...companyPresetGaps(params), ...customerContentGaps(params, content, s)];
}

export function isItemDefinitionComplete(
	params: DesignItemParams,
	content: ItemContent,
	spec?: ProductTypeSpec,
): boolean {
	return listItemDefinitionGaps(params, content, spec).length === 0;
}

export function missingCustomerFieldCodes(
	params: DesignItemParams,
	content: ItemContent,
	spec?: ProductTypeSpec,
): Set<string> {
	return new Set(
		listItemDefinitionGaps(params, content, spec)
			.filter((g) => g.side === "customer")
			.map((g) => g.code),
	);
}

export function definitionSummaryLabel(
	gaps: DefinitionGap[],
): string {
	const customer = gaps.filter((g) => g.side === "customer");
	if (customer.length === 0) return "定义已完成";
	return `待补客户项：${customer.map((g) => g.label).join("、")}`;
}