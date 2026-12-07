/** Editable label content (Phase 5) — separate from production params. */

import type { MaterialType } from "./catalog";
import type { ItemUploadSource } from "./upload-source";
import type { ParamImageAsset } from "./param-images";
import {
	mergeTextStylesMap,
	type TextStylesMap,
} from "./text-styles";

/** 画布视觉选项（product-parameters 画布项；非全部进工单硬字段） */
export interface ItemCanvasVisual {
	baseColor?: string;
	surfaceFinish?: string;
	cornerRadiusMm?: number;
	holeEdgeMm?: number;
}

export interface ItemContent {
	logoText: string;
	logoNote: string;
	brandName: string;
	composition: string;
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
	/** Phase 8：上传识别与确认状态（非可生产源文件） */
	uploadSource?: ItemUploadSource;
	/** 按产品参数键存 R2 参考图 / 必传图 */
	paramImages?: ParamImageAsset[];
	/** 模板/公司侧展示预设（客户未填写时仅用于画布预览，不计入定义完成） */
	companyPresetContent?: Partial<
		Pick<
			ItemContent,
			| "logoText"
			| "logoNote"
			| "brandName"
			| "composition"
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
	sizeLabel: "M / L / XL",
	languages: ["English"],
	careSymbols: ["wash_30", "no_bleach", "tumble_low"],
	layoutHint: "stacked",
};

export const CARE_SYMBOL_LABELS: Record<string, string> = {
	wash_30: "30°",
	no_bleach: "✕漂白",
	tumble_low: "低温烘干",
	iron_low: "低温熨烫",
	dry_clean: "干洗",
};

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
export function mergeItemContent(
	current: ItemContent,
	patch: Partial<ItemContent>,
): ItemContent {
	const {
		companyPresetContent: _dropped,
		textStyles: textStylesPatch,
		...customerPatch
	} = patch;
	const next: ItemContent = {
		...current,
		...customerPatch,
		companyPresetContent: current.companyPresetContent,
	};
	if (textStylesPatch !== undefined) {
		next.textStyles = mergeTextStylesMap(current.textStyles, textStylesPatch);
	}
	return next;
}

export function blankCustomerContentFields(): Pick<
	ItemContent,
	| "logoText"
	| "logoNote"
	| "brandName"
	| "composition"
	| "sizeLabel"
	| "careSymbols"
> {
	return {
		logoText: "",
		logoNote: "",
		brandName: "",
		composition: "",
		sizeLabel: "",
		careSymbols: [],
	};
}

/** 模板进入项目时写入的公司展示预设（非客户交付值） */
export function buildCompanyPresetContent(
	materialType: MaterialType,
	brandMark: string,
): NonNullable<ItemContent["companyPresetContent"]> {
	const mark = brandMark.trim() || "样式参考";
	const base = {
		logoText: mark,
		brandName: mark,
	};
	switch (materialType) {
		case "size_label":
			return { ...base, sizeLabel: mark.length <= 4 ? mark : "M" };
		case "care_label":
			return {
				...base,
				composition: "面料：棉 80% · 聚酯纤维 20%（模板示例）",
				careSymbols: ["wash_30", "no_bleach", "tumble_low"],
			};
		case "hangtag":
			return { ...base, logoNote: "模板示例文案" };
		default:
			return base;
	}
}

/** 模板进入：客户字段留空，公司展示写入 companyPresetContent */
export function templateItemContent(
	materialType: MaterialType,
	brandMark: string,
	languages: string[],
): ItemContent {
	const blank = blankCustomerContentFields();
	const langs = languages.length ? languages : ["English"];
	const base = defaultContentForMaterial(materialType, "", langs);
	return {
		...base,
		...blank,
		languages: langs,
		companyPresetContent: buildCompanyPresetContent(materialType, brandMark),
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
		case "main_label":
			return {
				...base,
				composition: "",
				sizeLabel: "",
				careSymbols: [],
				layoutHint: "compact",
				canvasVisual: { baseColor: "#f5f2eb" },
			};
		case "size_label":
			return {
				...base,
				composition: "",
				sizeLabel: "M / L / XL",
				careSymbols: [],
				layoutHint: "compact",
			};
		case "hangtag":
			return {
				...base,
				composition: "",
				sizeLabel: "",
				careSymbols: [],
				layoutHint: "stacked",
				logoNote: "吊牌 MVP 占位文案",
				canvasVisual: {
					surfaceFinish: "哑膜",
					cornerRadiusMm: 0,
					holeEdgeMm: 4,
				},
			};
		case "care_label":
		default:
			return {
				...DEFAULT_ITEM_CONTENT,
				logoText: brand,
				brandName: brand,
				languages: langs,
			};
	}
}