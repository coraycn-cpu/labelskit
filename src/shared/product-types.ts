/**
 * Code-defined product types (能力边界). Source: docs/product-parameters.md
 * Admin is read-only; templates pick parameter combinations on top of these types.
 */

import type { MaterialType } from "./catalog";

export type ParamEditSurface = "canvas" | "form";

/** 参数图片规则 — 对齐 docs/product-parameters.md */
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
	materialPresets: string[];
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

const MAIN_LABEL_PARAMS: ProductParamSpec[] = [
	param("processCategory", "工艺大类", "织唛；印唛；热转印", "form"),
	param("processDetail", "织造/印刷细分", "平纹织、缎面织、提花织", "form", "none", "模板锁定 process"),
	param("material", "底布材质名称", "涤纶织唛、高密织唛、仿棉纱等", "canvas", "optional", undefined, "material"),
	param("fiberContent", "纱线/成分说明", "100% Polyester 等", "canvas"),
	param("baseColor", "底色", "本白、漂白、黑、藏青", "canvas", "optional"),
	param("pantoneSystem", "色号体系", "Pantone TCX/TPX", "form"),
	param("colorCount", "颜色数量", "织唛 1–12 色", "form"),
	param("finishedWidthMm", "成品宽度 (mm)", "8–40；T恤常见 10–15", "canvas", "none", undefined, "finishedWidthMm"),
	param("finishedHeightMm", "成品长度 (mm)", "30–80；领标 40–70", "canvas", "none", undefined, "finishedHeightMm"),
	param("blankLengthMm", "裁片/展开长度 (mm)", "随折法自动余量", "canvas"),
	param("foldMethod", "折法", "端折、中折、对折、平标", "canvas", "none", undefined, "foldMethod"),
	param("edgeFinish", "切边/锁边", "热切、超声波、激光", "form"),
	param("sewPlacement", "车缝安装位置", "后领中间；偏左/右", "canvas", "none", undefined, "sewPlacement"),
	param("sewMethod", "车缝方式", "两端夹缝；对折夹缝", "canvas"),
	param("seamAllowanceMm", "缝份 (mm)", "≥6–8 夹缝；2–3 留白", "canvas", "none", undefined, "seamAllowanceMm"),
	param("minGlyphHeightMm", "最小字高 (mm)", "织造 ≥1.5–2", "canvas"),
	param("safetyInsetMm", "设计安全边距 (mm)", "距切边 1.5–2", "canvas", "none", undefined, "safetyInsetMm"),
	param("stiffness", "挺度/厚度", "薄软 vs 高密硬挺", "form"),
	param("washFastness", "耐洗/色牢度", "水洗、干洗要求", "form"),
	param("sizeToleranceMm", "尺寸公差 (mm)", "±0.5–1", "form"),
	param("brandText", "品牌名称文字", "中文/英文", "canvas", "none", undefined, "content.brandName"),
	param("seriesText", "副标/系列文案", "RN、系列名", "canvas", "none", undefined, "content.logoText"),
	param("logoGraphic", "Logo / 图形标", "品牌图、字母标", "canvas", "required", undefined, "content.logoText"),
	param("decoration", "装饰线/框/底纹", "分割线、外框", "canvas"),
	param("registrationMark", "注册标识 ®™", "小字符", "canvas"),
	param("referenceImage", "参考图/样图", "实拍或渲染整体参考", "form", "optional", "非工单原图，供预览对照"),
	param("quantity", "数量", "小批 50–500", "form", "none", undefined, "quantity"),
	param("leadTime", "打样/交期", "打样 3–7 天；大货 7–15", "form", "none", undefined, "leadTimeDaysMin"),
];

const SIZE_LABEL_PARAMS: ProductParamSpec[] = [
	param("processCategory", "工艺大类", "与主唛一致", "form"),
	param("material", "材质名称", "涤纶织唛、塔夫绸印带", "canvas", "optional", undefined, "material"),
	param("colorScheme", "底色/配色", "与主唛一致或撞色", "canvas", "optional"),
	param("finishedWidthMm", "成品宽度 (mm)", "10–20", "canvas", "none", undefined, "finishedWidthMm"),
	param("finishedHeightMm", "成品长度 (mm)", "15–40", "canvas", "none", undefined, "finishedHeightMm"),
	param("foldMethod", "折法", "平标、端折为主", "canvas", "none", undefined, "foldMethod"),
	param("blankLengthMm", "裁片长度余量", "端折每侧 5–8 mm", "canvas"),
	param("sizeSystem", "尺码体系", "字母码 / 数字码", "form"),
	param("sizeValue", "尺码值", "S、M、L 等", "canvas", "none", undefined, "content.sizeLabel"),
	param("multiSizeLabel", "多码合一标", "否（单码）为主", "form"),
	param("auxText", "附加文字", "SIZE、尺码", "canvas"),
	param("fontStyle", "字型要求", "粗体无衬线；字高 ≥2 mm", "canvas"),
	param("sewPlacement", "车缝安装位置", "后领叠缝；偏左", "canvas", "none", undefined, "sewPlacement"),
	param("sewMethod", "车缝方式", "上边车缝；联缝", "canvas"),
	param("seamAllowanceMm", "缝份与安全边", "同主唛 2–3 mm", "canvas", "none", undefined, "seamAllowanceMm"),
	param("logoIcon", "Logo/小图标", "可选", "canvas", "optional"),
	param("sizeMainText", "尺码主文字", "单字母/数字", "canvas", "none", undefined, "content.sizeLabel"),
	param("border", "装饰线/边框", "简单框线", "canvas"),
	param("edgeFinish", "切边", "热切", "form"),
	param("colorCount", "颜色数", "1–3 色", "form"),
	param("quantity", "数量", "与分码数量一致", "form", "none", undefined, "quantity"),
	param("processNote", "工艺说明", "普通织唛 / 数码缩影", "form", "none", undefined, "process"),
];

const CARE_LABEL_PARAMS: ProductParamSpec[] = [
	param("processCategory", "工艺大类", "印唛为主", "form"),
	param("material", "带材材质", "涤纶缎面、塔夫绸、棉带", "canvas", "optional", undefined, "material"),
	param("printMethod", "印刷方式", "柔印、数码、热转印", "form", "none", undefined, "process"),
	param("finishedWidthMm", "成品宽度 (mm)", "18–25 常见", "canvas", "none", undefined, "finishedWidthMm"),
	param("finishedHeightMm", "成品长度 (mm)", "对折外露 40–80", "canvas", "none", undefined, "finishedHeightMm"),
	param("foldMethod", "折法", "中折、对折", "canvas", "none", undefined, "foldMethod"),
	param("blankLengthMm", "裁片/展开长度", "中折约 2×+余量", "canvas"),
	param("foldSewRelation", "折法与车缝关系", "侧缝上边；折入侧缝", "canvas", "none", undefined, "sewPlacement"),
	param("fiberContentText", "纤维含量文案", "面料：棉 80%…", "canvas", "none", undefined, "content.composition"),
	param("fiberNamingRules", "纤维名称规范", "GB/T 29862 词表", "form", "none", "规则引擎校验"),
	param("careSymbolSet", "维护符号组", "水洗等五个基本符号", "canvas", "none", undefined, "content.careSymbols"),
	param(
		"customCareSymbolGraphic",
		"自定义洗水符号图",
		"非 GB 标准库图形",
		"canvas",
		"optional",
		"选用自定义洗水符号时须上传",
	),
	param("symbolMinSize", "符号最小尺寸", "整行 ≥10 mm 建议", "canvas"),
	param("washTemp", "水洗温度", "30–95℃ 符号变体", "canvas"),
	param("bleachDryIronDryclean", "漂白/干燥/熨烫/干洗", "GB/T 8685", "canvas"),
	param("careText", "文字维护说明", "中英双语", "canvas"),
	param("languagePack", "语言版本", "中文为主 + 附加", "form", "none", undefined, "content.languages"),
	param("originCountry", "原产国/地", "Made in China", "canvas"),
	param("safetyCategory", "安全类别（可选）", "GB 18401", "canvas"),
	param("styleCode", "款号 / 货号", "品牌编码", "canvas"),
	param("barcode", "条形码 / EAN", "13 位 retail", "canvas"),
	param("layoutZones", "成分与符号分区", "上成分下符号", "canvas", "none", undefined, "content.layoutHint"),
	param("minTextHeightMm", "最小文字高度", "印唛 ≥1 mm", "canvas"),
	param("washFastness", "耐洗牢度", "≥3–4 级", "form"),
	param("inkColors", "底/字色", "白底黑字等", "canvas", "optional"),
	param("smallLogo", "品牌 Logo（小）", "可选", "canvas", "optional"),
	param("divider", "分割线/框线", "版式分隔", "canvas"),
	param("qrCode", "二维码/数字化标识", "辅助，不替代纤维标识", "canvas"),
	param("quantity", "数量", "与成衣件数一致", "form", "none", undefined, "quantity"),
	param("moq", "MOQ", "印唛 50–500", "form", "none", undefined, "moq"),
	param("durabilityRule", "耐久性标签要求", "GB/T 8685、29862", "form"),
];

const HANGTAG_PARAMS: ProductParamSpec[] = [
	param("materialCategory", "材质大类", "纸张（铜版/白卡）", "form"),
	param("paperName", "纸张名称", "双铜/铜版 A 级", "canvas", "optional", undefined, "material"),
	param("grammage", "克重 (g/m²)", "300 / 350", "canvas"),
	param("finishedWidthMm", "成品宽度 (mm)", "40–54", "canvas", "none", undefined, "finishedWidthMm"),
	param("finishedHeightMm", "成品高度 (mm)", "45–90", "canvas", "none", undefined, "finishedHeightMm"),
	param("sizePreset", "常见寸法参考", "90×54；45×90", "canvas"),
	param("bleedMm", "出血 (mm)", "四边各 1", "form"),
	param("printColors", "印刷色", "双面四色 CMYK", "form"),
	param("surfaceFinish", "表面处理", "哑膜、光膜", "canvas"),
	param("holePunch", "打孔", "单孔距边 3–5 mm", "canvas"),
	param("cornerRadius", "圆角", "直角 / R2–R3", "canvas"),
	param("stringMethod", "穿绳方式", "塑料吊粒 + 绳", "form"),
	param("stringColor", "吊绳颜色", "黑/白/透明", "canvas", "optional"),
	param("logoGraphic", "品牌 Logo", "主视觉", "canvas", "required", undefined, "content.logoText"),
	param("brandText", "品牌名称", "中文/英文", "canvas", "none", undefined, "content.brandName"),
	param("retailPrice", "售价/零售价", "数字+币种", "canvas"),
	param("styleCode", "款号 / 品名", "短文本", "canvas"),
	param("compositionSummary", "成分摘要", "可同步洗水唛", "canvas", "none", undefined, "content.composition"),
	param("sizeRepeat", "尺码（吊牌重复）", "S/M/L", "canvas", "none", undefined, "content.sizeLabel"),
	param("barcode", "条形码", "EAN-13 / Code128", "canvas"),
	param("decoration", "装饰线/色块", "版式", "canvas"),
	param("backContent", "反面内容", "退换说明等", "canvas", "none", undefined, "content.logoNote"),
	param("quantity", "数量", "500 张起常见", "form", "none", undefined, "quantity"),
	param("leadTime", "货期", "合版 2–5 天", "form", "none", undefined, "leadTimeDaysMin"),
];

/** 代码侧默认定义（新建产品种类仍只改此处；后台可覆盖已存四类） */
export const CODE_PRODUCT_TYPE_SPECS: Record<MaterialType, ProductTypeSpec> = {
	main_label: {
		id: "main_label",
		label: "主唛",
		summary: "后领品牌标，织唛/印唛/热转印",
		params: MAIN_LABEL_PARAMS,
		dimensionBounds: {
			finishedWidthMm: { min: 8, max: 40 },
			finishedHeightMm: { min: 30, max: 80 },
		},
		materialPresets: ["涤纶织唛", "高密织唛", "仿棉纱", "棉纱", "混纺", "提花织唛"],
	},
	size_label: {
		id: "size_label",
		label: "码标",
		summary: "尺码窄条，工艺与主唛一致",
		params: SIZE_LABEL_PARAMS,
		dimensionBounds: {
			finishedWidthMm: { min: 10, max: 20 },
			finishedHeightMm: { min: 15, max: 40 },
		},
		materialPresets: ["涤纶织唛", "塔夫绸印带", "缎面窄幅"],
	},
	care_label: {
		id: "care_label",
		label: "洗水唛",
		summary: "成分 + GB/T 8685 维护符号，印唛为主",
		params: CARE_LABEL_PARAMS,
		dimensionBounds: {
			finishedWidthMm: { min: 18, max: 50 },
			finishedHeightMm: { min: 30, max: 120 },
		},
		materialPresets: [
			"白色涤纶缎面",
			"黑色涤纶缎面",
			"涤纶塔夫绸",
			"棉带",
			"本色棉麻带",
		],
	},
	hangtag: {
		id: "hangtag",
		label: "基本款吊牌",
		summary: "铜版纸彩印 + 覆膜 + 打孔 + 穿绳（基本款）",
		params: HANGTAG_PARAMS,
		dimensionBounds: {
			finishedWidthMm: { min: 40, max: 54 },
			finishedHeightMm: { min: 45, max: 90 },
		},
		materialPresets: ["300g 铜版纸", "350g 铜版纸", "双铜 A 级", "白卡"],
	},
};

export const ALL_PRODUCT_TYPES: MaterialType[] = [
	"main_label",
	"size_label",
	"care_label",
	"hangtag",
];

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
	presetParamImages?: PresetParamImage[];
}

export type ProductTypeSource = "code" | "database";

export function productTypeSpecFromEditable(
	materialType: MaterialType,
	body: ProductTypeEditableBody,
): ProductTypeSpec {
	return { id: materialType, ...body };
}

export function editableBodyFromSpec(spec: ProductTypeSpec): ProductTypeEditableBody {
	return {
		label: spec.label,
		summary: spec.summary,
		params: spec.params,
		dimensionBounds: spec.dimensionBounds,
		materialPresets: spec.materialPresets,
		presetParamImages: spec.presetParamImages,
	};
}

export function isAllowedProductTypeId(
	materialType: string,
): materialType is MaterialType {
	return (ALL_PRODUCT_TYPES as string[]).includes(materialType);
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

/** Detail / marketing: what customers primarily change on canvas. */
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
		canvas: `画布改 ${stats.canvas} 项：${canvasLabels.join("、")}${stats.canvas > 5 ? "…" : ""}`,
		form: `表单 ${stats.form} 项：${formLabels.join("、")}${stats.form > 4 ? "…" : ""}`,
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
	const common = [
		{ id: "dimensions", label: pick(["finishedWidthMm"], "成品尺寸") },
		{ id: "material", label: pick(["material", "paperName"], "材质/底色") },
		{ id: "fold_sew", label: "折法与车缝示意" },
	];
	switch (materialType) {
		case "care_label":
			return [
				...common,
				{ id: "composition", label: "纤维成分文案" },
				{ id: "care_symbols", label: "维护符号" },
				{ id: "quantity", label: "数量" },
			];
		case "size_label":
			return [
				...common,
				{ id: "size_value", label: "尺码文字" },
				{ id: "quantity", label: "数量" },
			];
		case "hangtag":
			return [
				...common,
				{ id: "logo", label: "Logo 与品牌" },
				{ id: "barcode", label: "条形码（可选）" },
				{ id: "quantity", label: "数量" },
			];
		default:
			return [
				...common,
				{ id: "logo", label: "Logo / 品牌文字" },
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