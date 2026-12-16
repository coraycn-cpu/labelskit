/**
 * 空白标：后台可新建的展示实体（DB product_templates）。
 * 四类缝法只存在于代码（MaterialType + SEWING_SHAPES），后台只能选用其一。
 */

import type { MaterialType } from "./catalog";
import { PRODUCT_TYPE_LABELS } from "./catalog";
import type { TemplateSewingSpecValues } from "./sewing-spec";

/** 与 sewing-spec diagramSlots 中「实物参考图」键一致 */
export const BLANK_LABEL_PHYSICAL_CASE_SLOT = "physicalReference";

export const BLANK_LABEL_ADMIN_SECTION = "空白标";
export const BLANK_LABEL_LIST_TITLE = "空白标列表";
export const BLANK_LABEL_CREATE_LABEL = "新建空白标";

/** 前台样式库卡片：选用的是空白标，不再单独选「模板」 */
export const BLANK_LABEL_CATALOG_NOUN = "空白标";

export function stitchTypeLabel(materialType: MaterialType): string {
	return PRODUCT_TYPE_LABELS[materialType];
}

export function physicalCaseAssetKeyFromSpec(
	sewing: TemplateSewingSpecValues,
): string | null {
	const key = sewing.diagramAssetKeys?.[BLANK_LABEL_PHYSICAL_CASE_SLOT];
	return key?.trim() ? key : null;
}