import {
	baseColorLabelForHex,
	CANVAS_BASE_COLOR_SWATCHES,
} from "./canvas-color-swatches";
import type {
	ParamImageRule,
	PresetParamImage,
	ProductParamSpec,
	ProductTypeSpec,
} from "./product-types";

export type { PresetParamImage };

export function parseTypicalValueList(raw?: string): string[] {
	if (!raw?.trim()) return [];
	return [...new Set(raw.split(/[；;、,]/).map((s) => s.trim()).filter(Boolean))];
}

export function findPresetParamImage(
	spec: ProductTypeSpec,
	paramKey: string,
	value: string,
): PresetParamImage | undefined {
	const v = value.trim();
	if (!v) return undefined;
	return spec.presetParamImages?.find(
		(a) => a.paramKey === paramKey && a.value === v,
	);
}

export function upsertPresetParamImage(
	images: PresetParamImage[] | undefined,
	asset: PresetParamImage,
): PresetParamImage[] {
	const rest = (images ?? []).filter(
		(a) => !(a.paramKey === asset.paramKey && a.value === asset.value),
	);
	return [...rest, asset];
}

export function removePresetParamImage(
	images: PresetParamImage[] | undefined,
	paramKey: string,
	value: string,
): PresetParamImage[] {
	return (images ?? []).filter(
		(a) => !(a.paramKey === paramKey && a.value === value),
	);
}

export function isAllowedPresetImageValue(
	spec: Pick<ProductTypeSpec, "params" | "materialPresets">,
	paramKey: string,
	value: string,
): boolean {
	const v = value.trim();
	const slots = listPresetImageSlots(spec as ProductTypeSpec);
	const slot = slots.find((s) => s.paramKey === paramKey);
	return slot?.values.includes(v) ?? false;
}

export function prunePresetParamImages(
	spec: Pick<ProductTypeSpec, "params" | "materialPresets">,
	images: PresetParamImage[] | undefined,
): PresetParamImage[] {
	if (!images?.length) return [];
	const allowed = new Set(
		listPresetImageSlots(spec as ProductTypeSpec).flatMap((s) =>
			s.values.map((v) => `${s.paramKey}\0${v}`),
		),
	);
	return images.filter((a) => allowed.has(`${a.paramKey}\0${a.value}`));
}

export interface PresetImageSlot {
	paramKey: string;
	label: string;
	imageRule: ParamImageRule;
	values: string[];
}

function materialPresetParamKey(spec: ProductTypeSpec): string | null {
	if (
		spec.params.some((p) => p.key === "material" && p.imageRule !== "none")
	) {
		return "material";
	}
	if (
		spec.params.some((p) => p.key === "paperName" && p.imageRule !== "none")
	) {
		return "paperName";
	}
	return null;
}

/** 后台可上传预设图的参数与取值列表（材质行 + 带常见取值的图片参数） */
export function listPresetImageSlots(spec: ProductTypeSpec): PresetImageSlot[] {
	const slots: PresetImageSlot[] = [];
	const materialKey = materialPresetParamKey(spec);
	if (materialKey && spec.materialPresets.length > 0) {
		const def = spec.params.find((p) => p.key === materialKey)!;
		slots.push({
			paramKey: materialKey,
			label: def.label,
			imageRule: def.imageRule,
			values: spec.materialPresets,
		});
	}

	for (const p of spec.params) {
		if (p.imageRule === "none" || p.key === materialKey) continue;
		let values = parseTypicalValueList(p.typicalValues);
		if (p.key === "baseColor") {
			values = [
				...new Set([
					...values,
					...CANVAS_BASE_COLOR_SWATCHES.map((s) => s.label),
				]),
			];
		}
		if (values.length === 0) continue;
		slots.push({
			paramKey: p.key,
			label: p.label,
			imageRule: p.imageRule,
			values,
		});
	}
	return slots;
}

/** 根据当前画布参数解析预设图查找键 */
export function paramValueForPresetLookup(
	param: ProductParamSpec,
	item: {
		material?: string;
		baseColorHex?: string;
	},
): string | undefined {
	if (param.key === "material" || param.key === "paperName") {
		return item.material?.trim() || undefined;
	}
	if (param.key === "baseColor") {
		return baseColorLabelForHex(item.baseColorHex) ?? item.baseColorHex;
	}
	return undefined;
}