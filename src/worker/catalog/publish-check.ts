import type { MaterialType } from "../../shared/catalog";
import type {
	ParameterPresetRecord,
	PublishCheckResult,
	TemplateRelationRecord,
} from "../../shared/template-admin";
import { physicalCaseAssetKeyFromSpec } from "../../shared/blank-label";
import type { ProductTemplateRecord } from "../../shared/template-admin";

const MVP_MATERIALS: MaterialType[] = [
	"double_end_main_label",
	"single_end_main_label",
	"single_end_size_label",
	"single_end_care_label",
];

export function runPublishCheck(input: {
	template: ProductTemplateRecord;
	presets: ParameterPresetRecord[];
	relations: TemplateRelationRecord[];
}): PublishCheckResult {
	const errors: string[] = [];
	const warnings: string[] = [];
	const { template, presets, relations } = input;

	if (!template.name.trim()) errors.push("空白标名称不能为空");
	if (!template.slug.trim()) errors.push("slug 不能为空");
	if (!template.materialId && !template.defaultMaterial.trim()) {
		errors.push("须绑定材料主数据或填写默认材料名称");
	}
	if (!template.defaultSize.trim()) errors.push("成品尺寸不能为空");
	if (
		!template.sewingSpec?.finishedWidthMm ||
		!template.sewingSpec?.finishedHeightMm
	) {
		errors.push("须在空白标上填写成品宽×高 (mm)");
	}
	if (!physicalCaseAssetKeyFromSpec(template.sewingSpec)) {
		errors.push("须上传实物案例图");
	}
	if (!template.preview?.brandMark?.trim()) {
		errors.push("预览品牌标识不能为空");
	}
	if (template.moq < 1) errors.push("MOQ 必须大于 0");
	if (template.referencePriceCents < 1) {
		warnings.push("参考单价为 0，前端将显示异常价格");
	}

	if (!MVP_MATERIALS.includes(template.materialType)) {
		errors.push("产品类型必须是前期四类缝制类型之一");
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