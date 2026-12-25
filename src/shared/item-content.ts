/** Editable label content (Phase 5) — separate from production params. */

import type { MaterialType, StylePreview } from "./catalog";
import type { ItemUploadSource } from "./upload-source";
import type { ParamImageAsset } from "./param-images";
import type { CanvasElementsMap } from "./canvas-element-layout";
import { resolveBlankLabelFacePreview } from "./blank-label-face-preview";
import {
	baseColorForStyleTone,
	defaultTextColorForBaseColor,
} from "./canvas-color-swatches";
import type { SampleReference } from "./sample-analysis";
import {
	defaultTextStyleForField,
	mergeTextStylesMap,
	TEXT_STYLE_FIELDS,
	type TextStyle,
	type TextStyleField,
	type TextStylesMap,
} from "./text-styles";

/** 画布视觉选项（product-parameters 画布项；非全部进工单硬字段） */
export interface ItemCanvasVisual {
	baseColor?: string;
	borderFrame?: boolean;
	borderFrameColor?: string;
	surfaceFinish?: string;
	cornerRadiusMm?: number;
	holeEdgeMm?: number;
}

export interface ItemContent {
	logoText: string;
	logoNote: string;
	brandName: string;
	composition: string;
	/** 洗标中文护理说明（多行） */
	careTextZh?: string;
	sizeLabel: string;
	languages: string[];
	careSymbols: string[];
	layoutHint: "stacked" | "compact" | "bilingual";
	canvasVisual?: ItemCanvasVisual;
	/**
	 * 客户侧文字排版（字体/字号/加粗/颜色），按字段键存。
	 * 不写入 companyPresetContent；合并时深合并单字段。
	 */
	textStyles?: TextStylesMap;
	/** 可编辑区内各元素的毫米布局（相对可编辑区左上角） */
	canvasElements?: CanvasElementsMap;
	/** 客户从画布/列表移除的固定槽位元素键（可再通过「添加」类入口加回） */
	dismissedCanvasElementKeys?: string[];
	/** 附加图片槽 id（与 canvasElements `extraIcon:{id}`、paramImages `extraIcon_{id}` 对应） */
	extraIconSlotIds?: string[];
	/** 自由文字槽（`text:{id}`） */
	textSlotIds?: string[];
	textSlotText?: Record<string, string>;
	/** 自由文字槽排版（`slotId` → TextStyle） */
	textSlotStyles?: Record<string, TextStyle>;
	/** 预设图标槽（`presetIcon:{id}` → catalog id） */
	presetIconSlotIds?: string[];
	presetIconBySlot?: Record<string, string>;
	/** 预设图标独立颜色（`slotId` → #RRGGBB；缺省随标面文字色） */
	presetIconColors?: Record<string, string>;
	/** Phase 8：上传识别与确认状态（非可生产源文件） */
	uploadSource?: ItemUploadSource;
	/** 按产品参数键存 R2 参考图 / 必传图 */
	paramImages?: ParamImageAsset[];
	/** 成衣面料预设 id（洗标轻量编辑；可改内容后仍保留溯源） */
	garmentFabricPresetId?: string;
	careCompositionEntered?: true;
	careRecommendationMode?: "automatic" | "selected" | "manual";
	careEditedFields?: Array<"careTextZh" | "careSymbols">;
	/** 模板/公司侧展示预设（客户未填写时仅用于画布预览，不计入定义完成） */
	companyPresetContent?: Partial<
		Pick<
			ItemContent,
			| "logoText"
			| "logoNote"
			| "brandName"
			| "composition"
			| "careTextZh"
			| "sizeLabel"
			| "careSymbols"
			| "textStyles"
		>
	>;
}

export const DEFAULT_ITEM_CONTENT: ItemContent = {
	logoText: "YOUR BRAND",
	logoNote: "",
	brandName: "YOUR BRAND",
	composition: "80% COTTON · 20% POLY",
	careTextZh: "",
	sizeLabel: "M / L / XL",
	languages: ["English"],
	careSymbols: ["wash_30", "no_bleach", "tumble_low"],
	layoutHint: "stacked",
};

const CARE_TEMPLATE_COMPOSITION = "面料：棉 80% · 聚酯纤维 20%（模板示例）";

/** Unmarked legacy defaults are examples, not customer-supplied fiber content. */
export function washLabelCompositionProvided(content: ItemContent): boolean {
	const value = typeof content.composition === "string" ? content.composition.trim() : "";
	if (!value || content.dismissedCanvasElementKeys?.includes("composition")) return false;
	const normalized = value.normalize("NFKC");
	if (
		normalized === CARE_TEMPLATE_COMPOSITION.normalize("NFKC") ||
		normalized === "80% COTTON · 20% POLY(识别 mock)"
	) return false;
	if (content.careCompositionEntered === true) return true;
	const companyValue = content.companyPresetContent?.composition;
	if (typeof companyValue === "string" && normalized === companyValue.trim().normalize("NFKC")) return false;
	return normalized !== DEFAULT_ITEM_CONTENT.composition;
}

export { CARE_SYMBOL_LABELS } from "./care-symbols";

export function contentFromProjectBrand(
	brandName: string,
	languages: string[],
): ItemContent {
	return {
		...DEFAULT_ITEM_CONTENT,
		logoText: brandName || DEFAULT_ITEM_CONTENT.logoText,
		brandName: brandName || DEFAULT_ITEM_CONTENT.brandName,
		languages: languages.length ? languages : DEFAULT_ITEM_CONTENT.languages,
	};
}

/** 客户内容合并：禁止通过 PATCH 改写模板入库时的公司展示快照。 */
export type ItemContentMergePatch = Partial<ItemContent> & {
	/** 从 canvasElements 中删除这些键（merge 时 spread 无法删键） */
	removeCanvasElementKeys?: string[];
};

export function mergeItemContent(
	current: ItemContent,
	patch: ItemContentMergePatch,
): ItemContent {
	const {
		canvasVisual: canvasVisualPatch,
		textStyles: textStylesPatch,
		textSlotStyles: textSlotStylesPatch,
		presetIconColors: presetIconColorsPatch,
		canvasElements: canvasElementsPatch,
		removeCanvasElementKeys,
		...customerPatch
	} = patch;
	const next: ItemContent = {
		...current,
		...customerPatch,
		companyPresetContent: current.companyPresetContent,
	};
	if (canvasVisualPatch !== undefined) {
		next.canvasVisual = {
			...(current.canvasVisual ?? {}),
			...canvasVisualPatch,
		};
		if (next.canvasVisual.borderFrameColor === "") {
			delete next.canvasVisual.borderFrameColor;
		}
	}
	if (textStylesPatch !== undefined) {
		next.textStyles = mergeTextStylesMap(current.textStyles, textStylesPatch);
	}
	const removedTextSlots = (removeCanvasElementKeys ?? []).filter((k) =>
		k.startsWith("text:"),
	);
	if (textSlotStylesPatch !== undefined || removedTextSlots.length > 0) {
		const merged: Record<string, TextStyle> = {
			...(current.textSlotStyles ?? {}),
		};
		for (const [slotId, stylePatch] of Object.entries(
			textSlotStylesPatch ?? {},
		)) {
			if (stylePatch == null) {
				delete merged[slotId];
			} else {
				merged[slotId] = { ...merged[slotId], ...stylePatch };
			}
		}
		for (const k of removedTextSlots) {
			delete merged[k.slice("text:".length)];
		}
		if (Object.keys(merged).length > 0) {
			next.textSlotStyles = merged;
		} else {
			delete next.textSlotStyles;
		}
	}
	const removedPresetSlots = (removeCanvasElementKeys ?? []).filter((k) =>
		k.startsWith("presetIcon:"),
	);
	if (presetIconColorsPatch !== undefined || removedPresetSlots.length > 0) {
		const mergedColors: Record<string, string> = {
			...(current.presetIconColors ?? {}),
		};
		for (const [slotId, colorVal] of Object.entries(
			presetIconColorsPatch ?? {},
		)) {
			if (!colorVal) {
				delete mergedColors[slotId];
			} else {
				mergedColors[slotId] = colorVal;
			}
		}
		for (const k of removedPresetSlots) {
			delete mergedColors[k.slice("presetIcon:".length)];
		}
		if (Object.keys(mergedColors).length > 0) {
			next.presetIconColors = mergedColors;
		} else {
			delete next.presetIconColors;
		}
	}
	if (
		canvasElementsPatch !== undefined ||
		(removeCanvasElementKeys?.length ?? 0) > 0
	) {
		const merged = { ...current.canvasElements };
		if (canvasElementsPatch) {
			Object.assign(merged, canvasElementsPatch);
		}
		for (const k of removeCanvasElementKeys ?? []) {
			delete merged[k];
		}
		next.canvasElements =
			Object.keys(merged).length > 0 ? merged : undefined;
	}
	if (
		"textSlotIds" in patch &&
		(patch.textSlotIds?.length ?? 0) === 0
	) {
		delete next.textSlotIds;
	}
	if (
		"extraIconSlotIds" in patch &&
		(patch.extraIconSlotIds?.length ?? 0) === 0
	) {
		delete next.extraIconSlotIds;
	}
	if (
		"presetIconSlotIds" in patch &&
		(patch.presetIconSlotIds?.length ?? 0) === 0
	) {
		delete next.presetIconSlotIds;
	}
	if (
		"textSlotText" in patch &&
		patch.textSlotText &&
		Object.keys(patch.textSlotText).length === 0
	) {
		delete next.textSlotText;
	}
	if (
		"presetIconBySlot" in patch &&
		patch.presetIconBySlot &&
		Object.keys(patch.presetIconBySlot).length === 0
	) {
		delete next.presetIconBySlot;
	}
	return next;
}

/** 画布自动保存等提交的整份 content：未出现的可选槽位字段应从库中清除。 */
const CONTENT_SNAPSHOT_OPTIONAL_KEYS = [
	"canvasElements",
	"dismissedCanvasElementKeys",
	"extraIconSlotIds",
	"textSlotIds",
	"textSlotText",
	"textSlotStyles",
	"presetIconSlotIds",
	"presetIconBySlot",
	"presetIconColors",
] as const satisfies readonly (keyof ItemContent)[];

export function applyItemContentSnapshot(
	current: ItemContent,
	snapshot: Partial<ItemContent>,
): ItemContent {
	const next = mergeItemContent(current, snapshot);
	for (const key of CONTENT_SNAPSHOT_OPTIONAL_KEYS) {
		if (!(key in snapshot)) {
			delete next[key];
		}
	}
	if (snapshot.canvasElements !== undefined) {
		next.canvasElements = Object.keys(snapshot.canvasElements).length
			? snapshot.canvasElements
			: undefined;
	}
	return next;
}

export function blankCustomerContentFields(): Pick<
	ItemContent,
	| "logoText"
	| "logoNote"
	| "brandName"
	| "composition"
	| "careTextZh"
	| "sizeLabel"
	| "careSymbols"
> {
	return {
		logoText: "",
		logoNote: "",
		brandName: "",
		composition: "",
		careTextZh: "",
		sizeLabel: "",
		careSymbols: [],
	};
}

function presetTextStylesForMaterial(
	materialType: MaterialType,
	defaultColor?: string,
): TextStylesMap {
	const fields: TextStyleField[] = [];
	switch (materialType) {
		case "single_end_size_label":
			fields.push("sizeLabel");
			break;
		case "single_end_care_label":
			fields.push("composition", "careTextZh", "sizeLabel");
			break;
		default:
			fields.push("logoText", "logoNote");
			break;
	}
	const map: TextStylesMap = {};
	for (const field of fields) {
		const baseStyle = defaultTextStyleForField(field);
		map[field] = defaultColor ? { ...baseStyle, color: defaultColor } : baseStyle;
	}
	return map;
}

/** 模板进入项目时写入的公司展示预设（非客户交付值） */
export function buildCompanyPresetContent(
	materialType: MaterialType,
	brandMark: string,
	sampleReference?: SampleReference,
	previewTone?: StylePreview["tone"],
): NonNullable<ItemContent["companyPresetContent"]> {
	const mark = brandMark.trim() || "样式参考";
	const textColor = previewTone
		? defaultTextColorForBaseColor(baseColorForStyleTone(previewTone))
		: undefined;
	const base = {
		logoText: mark,
		brandName: mark,
		textStyles: presetTextStylesForMaterial(materialType, textColor),
	};
	const face = resolveBlankLabelFacePreview(materialType, brandMark, {
		sampleReference,
	});
	switch (materialType) {
		case "single_end_size_label":
			return { ...base, sizeLabel: face.sizeLabel ?? (mark.length <= 4 ? mark : "M") };
		case "single_end_care_label": {
			const hasSample = Boolean(
				sampleReference?.composition?.trim() ||
					sampleReference?.printedText?.trim() ||
					(sampleReference?.iconIds?.length ?? 0) > 0,
			);
			return {
				...base,
				composition:
					face.composition !== undefined && face.composition !== ""
						? face.composition
						: hasSample
							? ""
							: CARE_TEMPLATE_COMPOSITION,
				careTextZh: face.careTextZh ?? "",
				careSymbols: [...(face.careSymbols ?? [])],
			};
		}
		default:
			return base;
	}
}

/**
 * 进入画板时：客户字段仍空，但把标种默认文案与样式写入可编辑槽（覆盖 companyPreset 展示）。
 * 已有客户输入时不覆盖。
 */
export function seedCustomerCanvasDefaults(
	content: ItemContent,
	materialType: MaterialType,
	brandName: string,
	languages: string[],
): ItemContent {
	const defaults = defaultContentForMaterial(
		materialType,
		brandName,
		languages,
	);
	const preset = content.companyPresetContent;
	const patch: Partial<ItemContent> = {};

	const dismissed = content.dismissedCanvasElementKeys ?? [];
	if (!dismissed.includes("logoText") && !content.logoText.trim() && defaults.logoText) {
		patch.logoText = preset?.logoText ?? defaults.logoText;
	}
	if (!dismissed.includes("sizeLabel") && !content.sizeLabel.trim() && defaults.sizeLabel) {
		patch.sizeLabel = preset?.sizeLabel ?? defaults.sizeLabel;
	}
	const isCare = materialType === "single_end_care_label";
	const seedCare = !isCare || !content.careRecommendationMode;
	if (!isCare && !content.composition.trim() && defaults.composition) {
		patch.composition = preset?.composition ?? defaults.composition;
	}
	if (seedCare && !dismissed.includes("careTextZh") &&
		!(content.careTextZh?.trim() ?? "") && preset?.careTextZh?.trim()) {
		patch.careTextZh = preset.careTextZh;
	}
	if (
		seedCare &&
		!dismissed.includes("careSymbols") &&
		(!content.careSymbols || content.careSymbols.length === 0)
	) {
		if (preset !== undefined) {
			if (preset.careSymbols && preset.careSymbols.length > 0) {
				patch.careSymbols = [...preset.careSymbols];
			}
		} else if (defaults.careSymbols.length) {
			patch.careSymbols = [...defaults.careSymbols];
		}
	}

	const styleSeed = preset?.textStyles ?? presetTextStylesForMaterial(materialType);
	const nextStyles: TextStylesMap = { ...(content.textStyles ?? {}) };
	for (const field of TEXT_STYLE_FIELDS) {
		if (!nextStyles[field] && styleSeed[field]) {
			nextStyles[field] = styleSeed[field];
		}
	}
	if (Object.keys(nextStyles).length > 0) {
		patch.textStyles = nextStyles;
	}

	if (Object.keys(patch).length === 0) return content;
	const next = mergeItemContent(content, patch);
	return next;
}

/** 模板进入：客户字段留空，公司展示写入 companyPresetContent */
export function templateItemContent(
	materialType: MaterialType,
	brandMark: string,
	languages: string[],
	sampleReference?: SampleReference,
	previewTone?: StylePreview["tone"],
): ItemContent {
	const blank = blankCustomerContentFields();
	const langs = languages.length ? languages : ["English"];
	const base = defaultContentForMaterial(materialType, "", langs);
	return {
		...base,
		...blank,
		languages: langs,
		...(previewTone
			? {
					canvasVisual: {
						...(base.canvasVisual ?? {}),
						baseColor: baseColorForStyleTone(previewTone),
					},
				}
			: {}),
		companyPresetContent: buildCompanyPresetContent(
			materialType,
			brandMark,
			sampleReference,
			previewTone,
		),
	};
}

/** 按物料类型生成默认内容，避免主唛/码标/吊牌错用洗水标字段。 */
export function defaultContentForMaterial(
	materialType: MaterialType,
	brandName: string,
	languages: string[],
): ItemContent {
	const brand = brandName || DEFAULT_ITEM_CONTENT.brandName;
	const langs = languages.length ? languages : DEFAULT_ITEM_CONTENT.languages;
	const base = {
		logoText: brand,
		logoNote: "",
		brandName: brand,
		languages: langs,
		uploadSource: undefined as ItemContent["uploadSource"],
	};

	switch (materialType) {
		case "double_end_main_label":
		case "single_end_main_label":
			return {
				...base,
				composition: "",
				careTextZh: "",
				sizeLabel: "",
				careSymbols: [],
				layoutHint: "compact",
				canvasVisual: { baseColor: "#f5f2eb" },
			};
		case "single_end_size_label":
			return {
				...base,
				composition: "",
				careTextZh: "",
				sizeLabel: "M / L / XL",
				careSymbols: [],
				layoutHint: "compact",
			};
		case "single_end_care_label":
		default:
			return {
				...DEFAULT_ITEM_CONTENT,
				logoText: brand,
				brandName: brand,
				languages: langs,
			};
	}
}