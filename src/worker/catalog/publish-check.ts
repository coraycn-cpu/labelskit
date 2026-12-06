import type { MaterialType } from "../../shared/catalog";
import type {
	ParameterPresetRecord,
	PublishCheckResult,
	TemplateRelationRecord,
} from "../../shared/template-admin";
import type { ProductTemplateRecord } from "../../shared/template-admin";

const MVP_MATERIALS: MaterialType[] = [
	"care_label",
	"main_label",
	"size_label",
];

export function runPublishCheck(input: {
	template: ProductTemplateRecord;
	presets: ParameterPresetRecord[];
	relations: TemplateRelationRecord[];
}): PublishCheckResult {
	const errors: string[] = [];
	const warnings: string[] = [];
	const { template, presets, relations } = input;

	if (!template.name.trim()) errors.push("模板名称不能为空");
	if (!template.slug.trim()) errors.push("slug 不能为空");
	if (!template.defaultMaterial.trim()) errors.push("默认材质不能为空");
	if (!template.defaultSize.trim()) errors.push("默认尺寸不能为空");
	if (!template.preview?.brandMark?.trim()) {
		errors.push("预览品牌标识不能为空");
	}
	if (template.moq < 1) errors.push("MOQ 必须大于 0");
	if (template.referencePriceCents < 1) {
		warnings.push("参考单价为 0，前端将显示异常价格");
	}

	if (!MVP_MATERIALS.includes(template.materialType) && !template.isPlaceholder) {
		warnings.push("非 MVP 物料类型，确认是否为吊牌占位");
	}

	if (presets.length === 0) {
		errors.push("至少需要一个参数方案");
	} else if (!presets.some((p) => p.isDefault)) {
		errors.push("需要标记一个默认参数方案");
	}

	for (const rel of relations) {
		if (!rel.relatedTemplateId) {
			errors.push("关联物料配置不完整");
		}
	}

	if (template.supportsSuite && relations.length === 0) {
		warnings.push("支持套装但未配置关联物料");
	}

	return { ok: errors.length === 0, errors, warnings };
}