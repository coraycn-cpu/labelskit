/**
 * 代码定义的缝制产品类型（能力边界）。
 * 前期四类：两端缝主唛、单端缝主唛、单端缝码标、单端缝洗水标。
 * 后台可改名称与定义，不可新建类型。
 */

import {
	PRODUCT_TYPE_IDS,
	PRODUCT_TYPE_LABELS,
	isProductTypeId,
	type MaterialType,
} from "./catalog";
import {
	SEWING_SHAPES,
	type ProductSewingShape,
	sewingShapeFor,
} from "./sewing-spec";

export type ParamEditSurface = "canvas" | "form";

/** 参数图片规则 */
export type ParamImageRule = "required" | "optional" | "none";

export const PARAM_IMAGE_RULE_LABELS: Record<ParamImageRule, string> = {
	required: "必须上传",
	optional: "可以上传",
	none: "不需要图片",
};

export interface ProductParamSpec {
	key: string;
	label: string;
	typicalValues?: string;
	editSurface: ParamEditSurface;
	imageRule: ParamImageRule;
	remark?: string;
	/** Structured sync target (DesignItemParams key or item-content field). */
	bindsTo?: string;
}

export interface ProductDimensionBounds {
	finishedWidthMm: { min: number; max: number };
	finishedHeightMm: { min: number; max: number };
}

/** 产品类型级预设参考图（后台上传，存 R2，按参数键 + 取值绑定） */
export interface PresetParamImage {
	paramKey: string;
	value: string;
	fileName: string;
	mimeType: string;
	assetKey: string;
	uploadedAt: string;
}

export interface ProductTypeSpec {
	id: MaterialType;
	label: string;
	summary: string;
	params: ProductParamSpec[];
	dimensionBounds: ProductDimensionBounds;
	/** @deprecated 材料改走独立主数据；保留作种子/兼容文案 */
	materialPresets: string[];
	/** 工厂规格形态（成品尺寸、折/缝分段、车缝位、示意图位） */
	sewingShape: ProductSewingShape;
	presetParamImages?: PresetParamImage[];
}

function param(
	key: string,
	label: string,
	typicalValues: string,
	editSurface: ParamEditSurface,
	imageRule: ParamImageRule = "none",
	remark?: string,
	bindsTo?: string,
): ProductParamSpec {
	return { key, label, typicalValues, editSurface, imageRule, remark, bindsTo };
}

/** DB 覆盖定义时从代码默认补齐 imageRule / bindsTo */
export function mergeParamsWithCodeDefaults(
	stored: ProductParamSpec[],
	code: ProductParamSpec[],
): ProductParamSpec[] {
	const codeByKey = new Map(code.map((p) => [p.key, p]));
	return stored.map((p) => {
		const base = codeByKey.get(p.key);
		return {
			...p,
			imageRule: p.imageRule ?? base?.imageRule ?? "none",
			bindsTo: p.bindsTo ?? base?.bindsTo,
		};
	});
}

function sharedContentParams(kind: "main" | "size" | "care"): ProductParamSpec[] {
	const common: ProductParamSpec[] = [
		param(
			"materialRef",
			"材料（主数据）",
			"从材料库选用；预览填充观感",
			"form",
			"none",
			"绑定 materials 表，非自由新建类型",
			"material",
		),
		param(
			"finishedWidthMm",
			"成品宽度 (mm)",
			"见类型规格范围",
			"form",
			"none",
			"尺寸档下拉，非角点拉伸",
			"finishedWidthMm",
		),
		param(
			"finishedHeightMm",
			"成品高度 (mm)",
			"见类型规格范围",
			"form",
			"none",
			"尺寸档下拉",
			"finishedHeightMm",
		),
		param(
			"sewPlacement",
			"车缝位置",
			"下拉选用；预览标注可读",
			"form",
			"none",
			"不做 CAD 拖点",
			"sewPlacement",
		),
		param(
			"quantity",
			"数量",
			"小批起订",
			"form",
			"none",
			undefined,
			"quantity",
		),
		param(
			"leadTime",
			"打样/交期",
			"打样 3–7 天；大货 7–15",
			"form",
			"none",
			undefined,
			"leadTimeDaysMin",
		),
		param(
			"specDiagram",
			"规格线稿示意图",
			"类型/实物参考上传",
			"form",
			"optional",
			"示意图标注位",
		),
		param(
			"physicalReference",
			"实物参考图",
			"参考品牌实拍",
			"form",
			"optional",
		),
		param(
			"garmentSewReference",
			"成衣实缝参考图",
			"成衣上车缝位置示意",
			"form",
			"optional",
		),
	];

	if (kind === "main") {
		return [
			...common,
			param(
				"foldBackMm",
				"Fold Back（折回 mm）",
				"两端或单端折回分段",
				"form",
				"none",
				"规格线稿标注",
				"foldBackMm",
			),
			param(
				"seamAllowanceMm",
				"缝份 (mm)",
				"夹缝余量 / 留白",
				"form",
				"none",
				undefined,
				"seamAllowanceMm",
			),
			param(
				"brandText",
				"品牌名称文字",
				"中文/英文",
				"canvas",
				"none",
				undefined,
				"content.brandName",
			),
			param(
				"logoGraphic",
				"Logo / 图形标",
				"品牌图、字母标",
				"canvas",
				"required",
				undefined,
				"content.logoText",
			),
			param("process", "工艺", "织唛 / 印唛", "form", "none", undefined, "process"),
		];
	}

	if (kind === "size") {
		return [
			...common,
			param(
				"sizePipMm",
				"Size Pip（可见高 mm）",
				"可见区 + 顶缝折",
				"form",
				"none",
				undefined,
				"sizePipMm",
			),
			param(
				"foldBackMm",
				"顶缝折回 (mm)",
				"5–8 mm",
				"form",
				"none",
				undefined,
				"foldBackMm",
			),
			param(
				"seamAllowanceMm",
				"缝份 (mm)",
				"2–3 mm",
				"form",
				"none",
				undefined,
				"seamAllowanceMm",
			),
			param(
				"sizeValue",
				"尺码值",
				"S、M、L 等",
				"canvas",
				"none",
				undefined,
				"content.sizeLabel",
			),
			param("process", "工艺", "与主唛一致", "form", "none", undefined, "process"),
		];
	}

	return [
		...common,
		param(
			"seamAllowanceMm",
			"Seam Allowance（顶缝 mm）",
			"顶缝折入余量",
			"form",
			"none",
			undefined,
			"seamAllowanceMm",
		),
		param(
			"foldBackMm",
			"折位余量 (mm)",
			"中折工艺余量",
			"form",
			"none",
			undefined,
			"foldBackMm",
		),
		param(
			"fiberContentText",
			"纤维含量文案",
			"可由成衣面料预设带出",
			"canvas",
			"none",
			undefined,
			"content.composition",
		),
		param(
			"careSymbolSet",
			"洗涤符号组",
			"面料预设推荐，可改",
			"canvas",
			"none",
			undefined,
			"content.careSymbols",
		),
		param(
			"garmentFabricPreset",
			"成衣面料预设",
			"纯棉 / 纯涤纶 / 纯亚麻等",
			"form",
			"none",
			"一键带出成分+洗涤",
		),
		param(
			"layoutZones",
			"版式分区",
			"符号区 / 成分区 / 补充说明（固定）",
			"form",
			"optional",
			"客户不自由排版",
			"content.layoutHint",
		),
		param("process", "工艺", "印唛为主", "form", "none", undefined, "process"),
	];
}

function boundsFromShape(shape: ProductSewingShape): ProductDimensionBounds {
	return {
		finishedWidthMm: {
			min: shape.finishedWidthMm.min,
			max: shape.finishedWidthMm.max,
		},
		finishedHeightMm: {
			min: shape.finishedHeightMm.min,
			max: shape.finishedHeightMm.max,
		},
	};
}

/** 代码侧默认定义（新建产品种类仍只改此处；后台可覆盖已存四类） */
export const CODE_PRODUCT_TYPE_SPECS: Record<MaterialType, ProductTypeSpec> = {
	double_end_main_label: {
		id: "double_end_main_label",
		label: PRODUCT_TYPE_LABELS.double_end_main_label,
		summary: "后领主唛 · 两端夹缝；两侧 Fold Back + 车缝位标注",
		params: sharedContentParams("main"),
		dimensionBounds: boundsFromShape(SEWING_SHAPES.double_end_main_label),
		materialPresets: ["涤纶织唛", "高密织唛", "仿棉纱"],
		sewingShape: SEWING_SHAPES.double_end_main_label,
	},
	single_end_main_label: {
		id: "single_end_main_label",
		label: PRODUCT_TYPE_LABELS.single_end_main_label,
		summary: "后领主唛 · 单端/上边车缝；单侧 Fold Back",
		params: sharedContentParams("main"),
		dimensionBounds: boundsFromShape(SEWING_SHAPES.single_end_main_label),
		materialPresets: ["涤纶织唛", "高密织唛", "缎面织唛"],
		sewingShape: SEWING_SHAPES.single_end_main_label,
	},
	single_end_size_label: {
		id: "single_end_size_label",
		label: PRODUCT_TYPE_LABELS.single_end_size_label,
		summary: "尺码窄条 · Size Pip + 顶缝；常与主唛叠缝",
		params: sharedContentParams("size"),
		dimensionBounds: boundsFromShape(SEWING_SHAPES.single_end_size_label),
		materialPresets: ["涤纶织唛", "塔夫绸印带", "缎面窄幅"],
		sewingShape: SEWING_SHAPES.single_end_size_label,
	},
	single_end_care_label: {
		id: "single_end_care_label",
		label: PRODUCT_TYPE_LABELS.single_end_care_label,
		summary: "洗水标 · 顶 Seam Allowance；版式分区 + 面料预设",
		params: sharedContentParams("care"),
		dimensionBounds: boundsFromShape(SEWING_SHAPES.single_end_care_label),
		materialPresets: ["白色涤纶缎面", "黑色涤纶缎面", "涤纶塔夫绸"],
		sewingShape: SEWING_SHAPES.single_end_care_label,
	},
};

export const ALL_PRODUCT_TYPES: MaterialType[] = [...PRODUCT_TYPE_IDS];

/** @deprecated 浏览器回退用；Worker/已拉取 API 时请用解析后的定义 */
export const PRODUCT_TYPE_SPECS = CODE_PRODUCT_TYPE_SPECS;

export function getCodeProductTypeSpec(materialType: MaterialType): ProductTypeSpec {
	return CODE_PRODUCT_TYPE_SPECS[materialType];
}

/** 本地回退（画板首屏、离线） */
export function getProductTypeSpec(materialType: MaterialType): ProductTypeSpec {
	return CODE_PRODUCT_TYPE_SPECS[materialType];
}

export function listCodeProductTypeSpecs(): ProductTypeSpec[] {
	return ALL_PRODUCT_TYPES.map((id) => CODE_PRODUCT_TYPE_SPECS[id]);
}

export function listProductTypeSpecs(): ProductTypeSpec[] {
	return listCodeProductTypeSpecs();
}

export interface ProductTypeEditableBody {
	label: string;
	summary: string;
	params: ProductParamSpec[];
	dimensionBounds: ProductDimensionBounds;
	materialPresets: string[];
	sewingShape?: ProductSewingShape;
	presetParamImages?: PresetParamImage[];
}

export type ProductTypeSource = "code" | "database";

export function productTypeSpecFromEditable(
	materialType: MaterialType,
	body: ProductTypeEditableBody,
): ProductTypeSpec {
	return {
		id: materialType,
		label: body.label,
		summary: body.summary,
		params: body.params,
		dimensionBounds: body.dimensionBounds,
		materialPresets: body.materialPresets,
		sewingShape: body.sewingShape ?? sewingShapeFor(materialType),
		presetParamImages: body.presetParamImages,
	};
}

export function editableBodyFromSpec(spec: ProductTypeSpec): ProductTypeEditableBody {
	return {
		label: spec.label,
		summary: spec.summary,
		params: spec.params,
		dimensionBounds: spec.dimensionBounds,
		materialPresets: spec.materialPresets,
		sewingShape: spec.sewingShape,
		presetParamImages: spec.presetParamImages,
	};
}

export function isAllowedProductTypeId(
	materialType: string,
): materialType is MaterialType {
	return isProductTypeId(materialType);
}

export function productTypeSummaryStats(spec: ProductTypeSpec) {
	const canvas = spec.params.filter((p) => p.editSurface === "canvas").length;
	const form = spec.params.filter((p) => p.editSurface === "form").length;
	const imageRequired = spec.params.filter((p) => p.imageRule === "required").length;
	const imageOptional = spec.params.filter((p) => p.imageRule === "optional").length;
	return { total: spec.params.length, canvas, form, imageRequired, imageOptional };
}

export function formOnlyParams(materialType: MaterialType): ProductParamSpec[] {
	return PRODUCT_TYPE_SPECS[materialType].params.filter(
		(p) => p.editSurface === "form",
	);
}

export function canvasParams(materialType: MaterialType): ProductParamSpec[] {
	return PRODUCT_TYPE_SPECS[materialType].params.filter(
		(p) => p.editSurface === "canvas",
	);
}

/** 样式库卡片：按产品类型展示参数能力摘要 */
export function templateCatalogHighlights(
	materialType: MaterialType,
	spec?: ProductTypeSpec,
): { canvas: string; form: string } {
	const s = spec ?? getProductTypeSpec(materialType);
	const canvasLabels = s.params
		.filter((p) => p.editSurface === "canvas")
		.slice(0, 5)
		.map((p) => p.label);
	const formLabels = s.params
		.filter((p) => p.editSurface === "form")
		.slice(0, 4)
		.map((p) => p.label);
	const stats = productTypeSummaryStats(s);
	return {
		canvas: `内容 ${stats.canvas} 项：${canvasLabels.join("、")}${stats.canvas > 5 ? "…" : ""}`,
		form: `规格 ${stats.form} 项：${formLabels.join("、")}${stats.form > 4 ? "…" : ""}`,
	};
}

export function modifiableFieldHints(
	materialType: MaterialType,
	spec?: ProductTypeSpec,
): { id: string; label: string }[] {
	const canvas = spec
		? spec.params.filter((p) => p.editSurface === "canvas")
		: canvasParams(materialType);
	const pick = (keys: string[], fallback: string) =>
		canvas.find((p) => keys.includes(p.key))?.label ?? fallback;
	const lockedSpec = [
		{ id: "fold_sew_locked", label: "折位/车缝位（空白标已定，仅示意）" },
		{ id: "material_locked", label: "材料（空白标已定）" },
	];
	switch (materialType) {
		case "single_end_care_label":
			return [
				{ id: "dimensions", label: "成品尺寸（空白标尺寸档内）" },
				...lockedSpec,
				{ id: "composition", label: pick(["fiberContentText"], "成分文案") },
				{ id: "care_symbols", label: pick(["careSymbolSet"], "洗涤符号") },
				{ id: "fabric_preset", label: "成衣面料预设" },
				{ id: "quantity", label: "数量" },
			];
		case "single_end_size_label":
			return [
				{ id: "dimensions", label: "成品尺寸（空白标尺寸档内）" },
				...lockedSpec,
				{ id: "size_value", label: pick(["sizeValue"], "尺码文字") },
				{ id: "quantity", label: "数量" },
			];
		default:
			return [
				{ id: "dimensions", label: "成品尺寸（空白标尺寸档内）" },
				...lockedSpec,
				{ id: "logo", label: pick(["logoGraphic", "brandText"], "Logo 内容与大小") },
				{ id: "quantity", label: "数量" },
			];
	}
}

export interface ProductTypeApiRecord extends ProductTypeSpec {
	stats: ReturnType<typeof productTypeSummaryStats>;
	/** 可改名称与定义；不可在后台新增产品种类 */
	canCreateNew: false;
	source: ProductTypeSource;
}

export interface ProductTypesApiPayload {
	productTypes: ProductTypeApiRecord[];
}

export function buildProductTypesApiPayloadFromSpecs(
	specs: ProductTypeSpec[],
	source: ProductTypeSource = "database",
): ProductTypesApiPayload {
	return {
		productTypes: specs.map((spec) => ({
			...spec,
			stats: productTypeSummaryStats(spec),
			canCreateNew: false,
			source,
		})),
	};
}

/** 仅代码默认（无 DB 时回退） */
export function buildCodeFallbackProductTypesPayload(): ProductTypesApiPayload {
	return buildProductTypesApiPayloadFromSpecs(
		listCodeProductTypeSpecs(),
		"code",
	);
}
