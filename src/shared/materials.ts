/**
 * 材料（材质）主数据 — 与产品类型并列的业务起点。
 * 对齐 docs/business-flow-checklist.md：图、可选颜色、成分等说明。
 */

import type { MaterialType } from "./catalog";
import { paramImageFileUrl } from "./param-images";

export const DEFAULT_MATERIAL_IMAGE_KEYS: Readonly<Record<string, string>> = {
	"mat-damask-woven": "/materials/damask-woven.jpg",
	"mat-poly-damask": "/materials/damask-woven.jpg",
	"mat-high-density": "/materials/damask-woven.jpg",
	"mat-satin-label": "/materials/satin-ribbon.jpg",
	"mat-satin-care": "/materials/satin-ribbon.jpg",
	"mat-narrow-satin": "/materials/satin-ribbon.jpg",
	"mat-cotton-label": "/materials/cotton-weave.jpg",
	"mat-recycled-poly": "/materials/recycled-poly.jpg",
};

export function materialImageUrl(
	assetKey: string | null | undefined,
): string | undefined {
	const trimmed = assetKey?.trim();
	if (!trimmed) return undefined;
	if (
		trimmed.startsWith("/") ||
		trimmed.startsWith("http://") ||
		trimmed.startsWith("https://") ||
		trimmed.startsWith("data:")
	) {
		return trimmed;
	}
	return paramImageFileUrl(trimmed);
}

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

export function resolveMaterialTextureUrl(
	materials: readonly MaterialRecord[],
	opts: { materialId?: string | null; materialName?: string | null },
): string | undefined {
	const withImg = materials.filter((m) => Boolean(materialImageUrl(m.imageAssetKey)));
	if (opts.materialId) {
		const byId = withImg.find((m) => m.id === opts.materialId);
		if (byId) return materialImageUrl(byId.imageAssetKey);
	}
	const name = opts.materialName?.trim() ?? "";
	if (name) {
		const byName = withImg.find((m) => m.name.trim() === name);
		if (byName) return materialImageUrl(byName.imageAssetKey);
		const patterns: Array<[RegExp, RegExp]> = [
			[/缎面|缎带|satin/i, /缎面|缎带|satin/i],
			[/棉|麻|cotton|linen/i, /棉|麻|cotton|linen/i],
			[/再生|recycled/i, /再生|recycled/i],
			[/织唛|damask|涤纶|高密|woven/i, /damask|织唛|woven/i],
		];
		for (const [inputRe, targetRe] of patterns) {
			if (!inputRe.test(name)) continue;
			const matched = withImg.find(
				(m) => targetRe.test(m.name) || targetRe.test(m.slug),
			);
			if (matched) return materialImageUrl(matched.imageAssetKey);
		}
	}
	return undefined;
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
