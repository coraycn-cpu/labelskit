import type { MaterialType } from "./catalog";
import type { DesignItemParams } from "./design";
import type { ItemContent } from "./item-content";
import { listItemDefinitionGaps } from "./item-definition";
import type { ProductTypeSpec } from "./product-types";
import { uploadBlocksLockedProduction } from "./upload-source";
import {
	CONFIRMATION_LABELS,
	missingConfirmations,
	type ItemParamConfirmations,
} from "./param-confirm";
import { withParamDefaults } from "./item-params";

export type CheckSeverity = "ok" | "warn" | "risk";

export interface ProductionCheckIssue {
	code: string;
	severity: CheckSeverity;
	message: string;
}

export interface ItemProductionCheck {
	status: CheckSeverity;
	issues: ProductionCheckIssue[];
	seamCheck: SeamPlacementCheck;
	missingConfirmations: (keyof ItemParamConfirmations)[];
	canShowLockedPrice: boolean;
}

export interface SeamPlacementCheck {
	status: CheckSeverity;
	messages: string[];
}

const CARE_SYMBOL_ZONE_RATIO = 0.28;

export function checkSeamPlacement(
	params: DesignItemParams,
): SeamPlacementCheck {
	const p = withParamDefaults(params);
	const messages: string[] = [];
	let status: CheckSeverity = "ok";

	const foldY = p.finishedHeightMm * p.foldLineRatio;
	const sewLineY = p.sewGuideOffsetMm;
	const careZoneBottom = p.finishedHeightMm * CARE_SYMBOL_ZONE_RATIO;

	if (
		p.materialType === "single_end_care_label" &&
		sewLineY < careZoneBottom &&
		sewLineY > 0
	) {
		// 可确认风险：warn 不阻断锁定；须勾选「车缝位」确认后 canShowLockedPrice 才为真
		status = elevate(status, "warn");
		messages.push(
			"车缝边可能压住护理符号区，请调整车缝位或勾选「车缝位已确认」以确认风险",
		);
	}

	if (p.sewGuideOffsetMm > p.finishedHeightMm * 0.4) {
		status = elevate(status, "warn");
		messages.push("车缝边位置偏下，请与车缝位说明一致");
	}

	if (!p.sewPlacement.trim()) {
		status = elevate(status, "risk");
		messages.push("车缝位未填写");
	}

	if (Math.abs(sewLineY - foldY) < 1.5 && p.foldMethod.includes("折")) {
		status = elevate(status, "warn");
		messages.push("车缝边与折线过近，打样前请核对");
	}

	if (messages.length === 0) {
		messages.push("车缝位检查通过");
	}

	return { status, messages };
}

export function computeItemProductionCheck(
	params: DesignItemParams,
	content?: ItemContent,
	productSpec?: ProductTypeSpec,
): ItemProductionCheck {
	const p = withParamDefaults(params);
	const issues: ProductionCheckIssue[] = [];
	let status: CheckSeverity = "ok";

	if (p.quantity < p.moq) {
		status = "risk";
		issues.push({
			code: "below_moq",
			severity: "risk",
			message: `数量低于 MOQ（${p.moq} pcs）`,
		});
	}
	if (p.safetyInsetMm < 2) {
		status = elevate(status, "warn");
		issues.push({
			code: "safety_inset",
			severity: "warn",
			message: "安全区过小，内容可能被裁切",
		});
	}
	if (p.finishedHeightMm < 12 || p.finishedWidthMm < 10) {
		status = "risk";
		issues.push({
			code: "size_floor",
			severity: "risk",
			message: "成品尺寸低于常见可生产下限",
		});
	}

	const seamCheck = checkSeamPlacement(params);
	if (seamCheck.status === "risk") status = "risk";
	else if (seamCheck.status === "warn" && status === "ok") status = "warn";

	for (const m of seamCheck.messages) {
		if (m === "车缝位检查通过") continue;
		issues.push({
			code: "seam",
			severity: seamCheck.status,
			message: m,
		});
	}

	const missing = missingConfirmations(params);
	for (const key of missing) {
		issues.push({
			code: `confirm_${key}`,
			severity: "warn",
			message: `${CONFIRMATION_LABELS[key]}尚未确认`,
		});
	}
	if (missing.length > 0 && status === "ok") status = "warn";

	const uploadBlock = content ? uploadBlocksLockedProduction(content) : null;
	if (uploadBlock) {
		status = "risk";
		issues.push({
			code: "upload_not_confirmed",
			severity: "risk",
			message: uploadBlock,
		});
	}

	if (content) {
		const definitionGaps = listItemDefinitionGaps(
			params,
			content,
			productSpec,
		);
		for (const gap of definitionGaps) {
			status = "risk";
			const prefix =
				gap.side === "customer" ? "客户待补" : "公司预设待齐";
			issues.push({
				code: `definition_${gap.code}`,
				severity: "risk",
				message: `${prefix}：${gap.label}`,
			});
		}
	}

	if (issues.length === 0) {
		issues.push({
			code: "ok",
			severity: "ok",
			message: "生产参数可进入报价",
		});
	}

	const definitionComplete =
		!content ||
		listItemDefinitionGaps(params, content, productSpec).length === 0;

	const canShowLockedPrice =
		status !== "risk" && missing.length === 0 && definitionComplete;

	return {
		status,
		issues,
		seamCheck,
		missingConfirmations: missing,
		canShowLockedPrice,
	};
}

function elevate(current: CheckSeverity, next: CheckSeverity): CheckSeverity {
	if (current === "risk" || next === "risk") return "risk";
	if (current === "warn" || next === "warn") return "warn";
	return "ok";
}

export function computeProjectProductionCheck(
	items: { id: string; params: DesignItemParams; content?: ItemContent }[],
	productSpecs?: Partial<Record<MaterialType, ProductTypeSpec>>,
): {
	status: CheckSeverity;
	itemChecks: Record<string, ItemProductionCheck>;
	allCanLock: boolean;
} {
	const itemChecks: Record<string, ItemProductionCheck> = {};
	let status: CheckSeverity = "ok";
	let allCanLock = items.length > 0;

	for (const item of items) {
		const spec = productSpecs?.[item.params.materialType];
		const check = computeItemProductionCheck(
			item.params,
			item.content,
			spec,
		);
		itemChecks[item.id] = check;
		if (check.status === "risk") status = "risk";
		else if (check.status === "warn" && status === "ok") status = "warn";
		if (!check.canShowLockedPrice) allCanLock = false;
	}

	return { status, itemChecks, allCanLock };
}