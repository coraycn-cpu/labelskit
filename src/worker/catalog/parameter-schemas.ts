import type { MaterialType } from "../../shared/catalog";
import type { ParamFieldDef, ParameterSchemaRecord } from "../../shared/template-admin";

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
	},
	{
		key: "finishedWidthMm",
		label: "成品宽度 (mm)",
		type: "number",
		min: 8,
		max: 120,
		required: true,
	},
	{
		key: "finishedHeightMm",
		label: "成品高度 (mm)",
		type: "number",
		min: 8,
		max: 150,
		required: true,
	},
	{
		key: "foldMethod",
		label: "折法",
		type: "select",
		options: FOLD_OPTIONS,
		required: true,
	},
	{
		key: "process",
		label: "工艺",
		type: "text",
		required: true,
	},
	{
		key: "sewPlacement",
		label: "车缝位",
		type: "text",
		required: true,
	},
	{
		key: "quantity",
		label: "数量",
		type: "number",
		min: 1,
		max: 1_000_000,
		required: true,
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
		label: "吊牌（占位）",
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