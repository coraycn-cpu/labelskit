import type {
	ParameterPresetRecord,
	PublishCheckResult,
	TemplateRelationRecord,
} from "../../shared/template-admin";
import { physicalCaseAssetKeyFromSpec } from "../../shared/blank-label";
import type { ProductTemplateRecord } from "../../shared/template-admin";
import {
	defaultFoldLabelForTaxonomy,
	resolveWovenTaxonomyFromSpec,
	syncMaterialTypeFromTaxonomy,
} from "../../shared/sewing-spec";
import { taxonomyPublishErrors } from "../../shared/woven-taxonomy";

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

	const taxonomy = resolveWovenTaxonomyFromSpec(
		template.materialType,
		template.sewingSpec,
	);
	errors.push(
		...taxonomyPublishErrors(
			taxonomy,
			template.materialId,
			template.defaultMaterial,
		),
	);

	const expectedMt = syncMaterialTypeFromTaxonomy(taxonomy);
	if (template.materialType !== expectedMt) {
		warnings.push(
			`缝制类型 ${template.materialType} 与四轴组合不一致，发布时将按四轴同步为 ${expectedMt}`,
		);
	}

	if (!template.defaultFold.trim()) {
		errors.push("须选择折叠方式");
	} else if (
		template.defaultFold !== defaultFoldLabelForTaxonomy(taxonomy)
	) {
		warnings.push("默认折法文案与折叠枚举不一致，发布建议同步");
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