import type { MaterialType } from "./catalog";
import type { ParamFieldDef, ParameterSchemaRecord } from "./template-admin";
import { getProductTypeSpec, type ProductTypeSpec } from "./product-types";

const FOLD_OPTIONS = [
	{ value: "平标", label: "平标" },
	{ value: "中折", label: "中折" },
	{ value: "对折", label: "对折" },
	{ value: "无折", label: "无折" },
	{ value: "端折", label: "端折" },
];

const COMMON_FIELDS: ParamFieldDef[] = [
	{
		key: "material",
		label: "材质",
		type: "text",
		required: true,
		editSurface: "canvas",
	},
	{
		key: "finishedWidthMm",
		label: "成品宽度 (mm)",
		type: "number",
		min: 8,
		max: 120,
		required: true,
		editSurface: "canvas",
	},
	{
		key: "finishedHeightMm",
		label: "成品高度 (mm)",
		type: "number",
		min: 8,
		max: 150,
		required: true,
		editSurface: "canvas",
	},
	{
		key: "foldMethod",
		label: "折法",
		type: "select",
		options: FOLD_OPTIONS,
		required: true,
		editSurface: "canvas",
	},
	{
		key: "process",
		label: "工艺",
		type: "text",
		required: true,
		editSurface: "form",
	},
	{
		key: "sewPlacement",
		label: "车缝位",
		type: "text",
		required: true,
		editSurface: "canvas",
	},
	{
		key: "quantity",
		label: "数量",
		type: "number",
		min: 1,
		max: 1_000_000,
		required: true,
		editSurface: "form",
	},
];

const FORM_EXTRA_FIELDS: ParamFieldDef[] = [
	{
		key: "leadTimeDaysMin",
		label: "交期起 (天)",
		type: "number",
		min: 1,
		max: 90,
		required: true,
		editSurface: "form",
	},
	{
		key: "leadTimeDaysMax",
		label: "交期止 (天)",
		type: "number",
		min: 1,
		max: 120,
		required: true,
		editSurface: "form",
	},
	{
		key: "moq",
		label: "MOQ",
		type: "number",
		min: 1,
		max: 1_000_000,
		required: true,
		editSurface: "form",
	},
];

const CARE_SEW_OPTIONS = [
	{ value: "侧缝 · 上边车缝", label: "侧缝 · 上边车缝" },
	{ value: "侧缝 · 折入侧缝", label: "侧缝 · 折入侧缝" },
	{ value: "下摆内侧", label: "下摆内侧" },
];

const MAIN_SEW_OPTIONS = [
	{ value: "后领中间 · 两端夹缝", label: "后领中间 · 两端夹缝" },
	{ value: "后领中间 · 对折夹缝", label: "后领中间 · 对折夹缝" },
	{ value: "后领 · 上边车缝", label: "后领 · 上边车缝" },
];

const SIZE_SEW_OPTIONS = [
	{ value: "后领 · 上边车缝 / 与主唛叠缝", label: "后领 · 与主唛叠缝" },
	{ value: "后领偏左 · 上边车缝", label: "后领偏左" },
];

const HANGTAG_SEW_OPTIONS = [
	{ value: "穿绳 / 挂钩（无车缝）", label: "穿绳 / 挂钩" },
];

function withSewPlacement(
	fields: ParamFieldDef[],
	options: { value: string; label: string }[],
): ParamFieldDef[] {
	return fields.map((f) =>
		f.key === "sewPlacement" ? { ...f, type: "select", options } : f,
	);
}

export const DEFAULT_PARAMETER_SCHEMAS: Record<
	MaterialType,
	Omit<ParameterSchemaRecord, "updatedAt">
> = {
	care_label: {
		id: "schema-care_label",
		materialType: "care_label",
		label: "洗水标",
		fields: withSewPlacement([...COMMON_FIELDS], CARE_SEW_OPTIONS),
	},
	main_label: {
		id: "schema-main_label",
		materialType: "main_label",
		label: "主唛",
		fields: withSewPlacement([...COMMON_FIELDS], MAIN_SEW_OPTIONS),
	},
	size_label: {
		id: "schema-size_label",
		materialType: "size_label",
		label: "码标",
		fields: withSewPlacement([...COMMON_FIELDS], SIZE_SEW_OPTIONS),
	},
	hangtag: {
		id: "schema-hangtag",
		materialType: "hangtag",
		label: "基本款吊牌",
		fields: withSewPlacement(
			COMMON_FIELDS.map((f) =>
				f.key === "foldMethod"
					? {
							...f,
							options: [{ value: "无折", label: "无折" }],
						}
					: f,
			),
			HANGTAG_SEW_OPTIONS,
		),
	},
};

export function defaultSchemaFor(materialType: MaterialType) {
	return DEFAULT_PARAMETER_SCHEMAS[materialType];
}

/** 工单/详情：全部结构化字段（含画布同步项，供选项与校验） */
export function fullSchemaFor(
	materialType: MaterialType,
	productSpec?: ProductTypeSpec,
) {
	const base = DEFAULT_PARAMETER_SCHEMAS[materialType];
	const resolved = productSpec ?? getProductTypeSpec(materialType);
	const bounds = resolved.dimensionBounds;
	const fields = base.fields.map((f) => {
		if (f.key === "finishedWidthMm") {
			return {
				...f,
				min: bounds.finishedWidthMm.min,
				max: bounds.finishedWidthMm.max,
			};
		}
		if (f.key === "finishedHeightMm") {
			return {
				...f,
				min: bounds.finishedHeightMm.min,
				max: bounds.finishedHeightMm.max,
			};
		}
		return f;
	});
	return {
		...base,
		label: resolved.label,
		fields: [...fields, ...FORM_EXTRA_FIELDS],
	};
}

export function schemaRecordForProductSpec(
	spec: ProductTypeSpec,
	updatedAt = "database",
): ParameterSchemaRecord {
	const full = fullSchemaFor(spec.id, spec);
	return {
		id: full.id,
		materialType: full.materialType,
		label: full.label,
		fields: full.fields,
		updatedAt,
	};
}

/** 画板右侧：仅「必须表单」项 */
export function formOnlySchemaFor(materialType: MaterialType) {
	const full = fullSchemaFor(materialType);
	return {
		...full,
		fields: full.fields.filter((f) => f.editSurface === "form"),
	};
}

export function schemaRecordFromCode(
	materialType: MaterialType,
): Omit<ParameterSchemaRecord, "updatedAt"> & { updatedAt: string } {
	const full = fullSchemaFor(materialType);
	return {
		id: full.id,
		materialType: full.materialType,
		label: full.label,
		fields: full.fields,
		updatedAt: "code-defined",
	};
}

export function allSchemasFromCode(): ParameterSchemaRecord[] {
	const types: MaterialType[] = [
		"main_label",
		"size_label",
		"care_label",
		"hangtag",
	];
	return types.map((t) => schemaRecordFromCode(t));
}