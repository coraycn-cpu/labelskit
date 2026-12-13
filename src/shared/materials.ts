/**
 * 材料（材质）主数据 — 与产品类型并列的业务起点。
 * 对齐 docs/business-flow-checklist.md：图、可选颜色、成分等说明。
 */

import type { MaterialType } from "./catalog";

export interface MaterialColorOption {
	id: string;
	label: string;
	/** CSS / hex 示意色，可空 */
	swatch?: string;
}

export interface MaterialRecord {
	id: string;
	slug: string;
	name: string;
	/** R2 asset key；空表示未上传 */
	imageAssetKey: string | null;
	colors: MaterialColorOption[];
	/** 成分等说明 */
	composition: string;
	description: string;
	/** 可配套生产的产品类型 */
	compatibleProductTypes: MaterialType[];
	status: "draft" | "published";
	createdAt: string;
	updatedAt: string;
}

export interface MaterialWritableBody {
	slug?: string;
	name: string;
	imageAssetKey?: string | null;
	colors?: MaterialColorOption[];
	composition?: string;
	description?: string;
	compatibleProductTypes?: MaterialType[];
	status?: "draft" | "published";
}

export interface MaterialsListResponse {
	materials: MaterialRecord[];
}

export function emptyMaterialDraft(): MaterialWritableBody {
	return {
		name: "",
		slug: "",
		imageAssetKey: null,
		colors: [],
		composition: "",
		description: "",
		compatibleProductTypes: [],
		status: "draft",
	};
}
