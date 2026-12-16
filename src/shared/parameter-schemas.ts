import {
	PRODUCT_TYPE_IDS,
	PRODUCT_TYPE_LABELS,
	type MaterialType,
} from "./catalog";
import type { ParamFieldDef, ParameterSchemaRecord } from "./template-admin";
import { getProductTypeSpec, type ProductTypeSpec } from "./product-types";
import { sewingShapeFor } from "./sewing-spec";

const COMMON_FIELDS: ParamFieldDef[] = [
	{
		key: "material",
		label: "材料名称",
		type: "text",
		required: true,
		editSurface: "form",
	},
	{
		key: "finishedWidthMm",
		label: "成品宽度 (mm)",
		type: "number",
		min: 8,
		max: 120,
		required: true,
		editSurface: "form",
	},
	{
		key: "finishedHeightMm",
		label: "成品高度 (mm)",
		type: "number",
		min: 8,
		max: 150,
		required: true,
		editSurface: "form",
	},
	{
		key: "foldMethod",
		label: "折法（展示用）",
		type: "select",
		options: [
			{ value: "两端折", label: "两端折" },
			{ value: "单端折", label: "单端折" },
			{ value: "顶缝折", label: "顶缝折" },
			{ value: "中折", label: "中折" },
			{ value: "平标", label: "平标" },
		],
		required: true,
		editSurface: "form",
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
		label: "车缝位置",
		type: "text",
		required: true,
		editSurface: "form",
	},
	{
		key: "foldBackMm",
		label: "Fold Back (mm)",
		type: "number",
		min: 0,
		max: 30,
		required: false,
		editSurface: "form",
	},
	{
		key: "sizePipMm",
		label: "Size Pip (mm)",
		type: "number",
		min: 0,
		max: 80,
		required: false,
		editSurface: "form",
	},
	{
		key: "seamAllowanceMm",
		label: "Seam Allowance (mm)",
		type: "number",
		min: 0,
		max: 20,
		required: true,
		editSurface: "form",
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

function withSewPlacement(
	fields: ParamFieldDef[],
	options: { value: string; label: string }[],
): ParamFieldDef[] {
	return fields.map((f) =>
		f.key === "sewPlacement" ? { ...f, type: "select", options } : f,
	);
}

function schemaForType(materialType: MaterialType): Omit<
	ParameterSchemaRecord,
	"updatedAt"
> {
	const shape = sewingShapeFor(materialType);
	return {
		id: `schema-${materialType}`,
		materialType,
		label: PRODUCT_TYPE_LABELS[materialType],
		fields: withSewPlacement([...COMMON_FIELDS], shape.sewPlacementOptions),
	};
}

export const DEFAULT_PARAMETER_SCHEMAS: Record<
	MaterialType,
	Omit<ParameterSchemaRecord, "updatedAt">
> = {
	double_end_main_label: schemaForType("double_end_main_label"),
	single_end_main_label: schemaForType("single_end_main_label"),
	single_end_size_label: schemaForType("single_end_size_label"),
	single_end_care_label: schemaForType("single_end_care_label"),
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

/** 前台画板：仅数量/交期等生产确认，规格由空白标锁定 */
export function customerProductionFormSchemaFor(materialType: MaterialType) {
	const form = formOnlySchemaFor(materialType);
	const allowed = new Set([
		"quantity",
		"leadTimeDaysMin",
		"leadTimeDaysMax",
	]);
	return {
		...form,
		fields: form.fields.filter((f) => allowed.has(String(f.key))),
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
	return PRODUCT_TYPE_IDS.map((t) => schemaRecordFromCode(t));
}
