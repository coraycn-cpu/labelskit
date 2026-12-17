import type { ItemContent } from "./item-content";
import type { MaterialType } from "./catalog";
import {
	findPresetParamImage,
	paramValueForPresetLookup,
} from "./preset-param-images";
import {
	getCodeProductTypeSpec,
	type ParamImageRule,
	type ProductParamSpec,
	type ProductTypeSpec,
} from "./product-types";

export interface ParamImageAsset {
	paramKey: string;
	fileName: string;
	mimeType: string;
	assetKey: string;
	uploadedAt: string;
}

export function paramImageFileUrl(assetKey: string): string {
	return `/api/files/${assetKey.split("/").map(encodeURIComponent).join("/")}`;
}

export function findParamImage(
	content: ItemContent,
	paramKey: string,
): ParamImageAsset | undefined {
	return content.paramImages?.find((a) => a.paramKey === paramKey);
}

export function upsertParamImage(
	content: ItemContent,
	asset: ParamImageAsset,
): ItemContent {
	const rest = (content.paramImages ?? []).filter(
		(a) => a.paramKey !== asset.paramKey,
	);
	return { ...content, paramImages: [...rest, asset] };
}

export function removeParamImage(
	content: ItemContent,
	paramKey: string,
): ItemContent {
	const next = (content.paramImages ?? []).filter(
		(a) => a.paramKey !== paramKey,
	);
	return { ...content, paramImages: next.length ? next : undefined };
}

export function paramsWithImageRules(
	spec: ProductTypeSpec,
	rule: ParamImageRule | ParamImageRule[],
): ProductParamSpec[] {
	const rules = Array.isArray(rule) ? rule : [rule];
	return spec.params.filter((p) => rules.includes(p.imageRule));
}

export function missingRequiredParamImages(
	spec: ProductTypeSpec,
	content: ItemContent,
): ProductParamSpec[] {
	return paramsWithImageRules(spec, "required").filter(
		(p) => !findParamImage(content, p.key),
	);
}

export function checkRequiredParamImagesForItem(
	materialType: MaterialType,
	content: ItemContent,
	spec?: ProductTypeSpec,
): string[] {
	const s = spec ?? getCodeProductTypeSpec(materialType);
	return missingRequiredParamImages(s, content).map(
		(p) => `须上传图片：${p.label}（${p.key}）`,
	);
}

/** Maps param keys to canvas fill roles for preview. */
export type ParamImagePreviewRole = "logo" | "material" | "color";

export function previewRoleForParamKey(paramKey: string): ParamImagePreviewRole {
	if (paramKey.startsWith("extraIcon_")) return "logo";
	if (
		paramKey === "logoGraphic" ||
		paramKey === "logoIcon" ||
		paramKey === "smallLogo" ||
		paramKey === "customCareSymbolGraphic"
	) {
		return "logo";
	}
	if (paramKey === "material" || paramKey === "paperName") {
		return "material";
	}
	return "color";
}

export function resolveCanvasPreviewImages(
	content: ItemContent,
	spec: ProductTypeSpec,
	item?: {
		material?: string;
		baseColorHex?: string;
	},
): {
	logoUrl?: string;
	materialTextureUrl?: string;
	colorSwatchUrl?: string;
} {
	const out: {
		logoUrl?: string;
		materialTextureUrl?: string;
		colorSwatchUrl?: string;
	} = {};

	const apply = (paramKey: string, assetKey: string) => {
		const url = paramImageFileUrl(assetKey);
		const role = previewRoleForParamKey(paramKey);
		if (role === "logo" && !out.logoUrl) out.logoUrl = url;
		if (role === "material" && !out.materialTextureUrl) {
			out.materialTextureUrl = url;
		}
		if (role === "color" && !out.colorSwatchUrl) out.colorSwatchUrl = url;
	};

	for (const p of spec.params) {
		if (p.imageRule === "none") continue;
		const uploaded = findParamImage(content, p.key);
		if (uploaded) {
			apply(p.key, uploaded.assetKey);
			continue;
		}
		if (!item) continue;
		const value = paramValueForPresetLookup(p, item);
		if (!value) continue;
		const preset = findPresetParamImage(spec, p.key, value);
		if (preset) apply(p.key, preset.assetKey);
	}

	return out;
}