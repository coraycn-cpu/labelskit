import type { MaterialType } from "./catalog";
import type { DesignItemParams, DesignItemRecord } from "./design";
import { listItemDefinitionGaps } from "./item-definition";
import type { ProductTypeSpec } from "./product-types";
import { getCodeProductTypeSpec } from "./product-types";
import {
	computeProjectProductionCheck,
	type CheckSeverity,
	type ItemProductionCheck,
} from "./production-check";
import { withParamDefaults } from "./item-params";

export type QuoteStatus =
	| "reference"
	| "auto"
	| "partial_pending"
	| "confirmed"
	| "locked";

export interface PriceTier {
	minQty: number;
	unitCents: number;
	label: string;
}

export interface ItemQuoteLine {
	itemId: string;
	materialType: MaterialType;
	name: string;
	quantity: number;
	moq: number;
	tierLabel: string;
	unitCents: number;
	subtotalCents: number;
	materialSurchargeCents: number;
	processSurchargeCents: number;
	sewSurchargeCents: number;
	plateFeeCents: number;
	sampleFeeCents: number;
	lineTotalCents: number;
}

export interface ProjectQuoteFees {
	bundleDiscountCents: number;
	bundleDiscountPercent: number;
	packagingCents: number;
	combinedShippingCents: number;
	rushFeeCents: number;
}

export interface ProjectQuote {
	status: QuoteStatus;
	statusLabel: string;
	canLock: boolean;
	lockBlockedReason?: string;
	generatedAt: string;
	itemLines: ItemQuoteLine[];
	fees: ProjectQuoteFees;
	itemsSubtotalCents: number;
	projectTotalCents: number;
	currency: "USD";
}

const BASE_AREA_MM2 = 40 * 60;

const DEFAULT_TIERS: PriceTier[] = [
	{ minQty: 5000, unitCents: 0, label: "5000+" },
	{ minQty: 2000, unitCents: 0, label: "2000–4999" },
	{ minQty: 1000, unitCents: 0, label: "1000–1999" },
	{ minQty: 500, unitCents: 0, label: "500–999" },
	{ minQty: 0, unitCents: 0, label: "<500" },
];

function resolveTier(baseUnitCents: number, quantity: number): PriceTier & { unitCents: number } {
	const areaFactor = 1;
	// DEFAULT_TIERS 从大批量到小批量排列；折扣须同向——大批量折扣更大
	const discounts = [0.14, 0.1, 0.06, 0.03, 0];
	const scaled = DEFAULT_TIERS.map((t, idx) => {
		const discount = discounts[idx] ?? 0;
		return {
			...t,
			unitCents: Math.round(baseUnitCents * areaFactor * (1 - discount)),
		};
	});
	for (const tier of scaled) {
		if (quantity >= tier.minQty) return tier;
	}
	return scaled[scaled.length - 1];
}

function materialSurchargeCents(material: string): number {
	const m = material.toLowerCase();
	if (m.includes("棉") || m.includes("cotton")) return 8;
	if (m.includes("缎") || m.includes("satin")) return 15;
	if (m.includes("植绒") || m.includes("flock")) return 22;
	return 0;
}

function processSurchargeCents(process: string): number {
	const p = process.toLowerCase();
	let cents = 0;
	if (p.includes("烫金") || p.includes("foil")) cents += 35;
	if (p.includes("紫外") || p.includes("uv")) cents += 28;
	if (p.includes("刺绣") || p.includes("embroid")) cents += 45;
	return cents;
}

function sewSurchargeCents(params: DesignItemParams): number {
	const p = withParamDefaults(params);
	if (p.sewGuideOffsetMm > 0.5 || p.seamAllowanceMm > 4) return 12;
	return 0;
}

function plateAndSampleFees(materialType: MaterialType): {
	plate: number;
	sample: number;
} {
	switch (materialType) {
		case "single_end_care_label":
			return { plate: 8500, sample: 4500 };
		case "double_end_main_label":
			return { plate: 12000, sample: 5500 };
		case "single_end_main_label":
			return { plate: 11000, sample: 5200 };
		case "single_end_size_label":
			return { plate: 6500, sample: 3500 };
		default:
			return { plate: 8000, sample: 4000 };
	}
}

export function computeItemQuoteLine(
	item: Pick<DesignItemRecord, "id" | "materialType" | "name" | "params">,
): ItemQuoteLine {
	const p = withParamDefaults(item.params);
	const areaFactor =
		(p.finishedWidthMm * p.finishedHeightMm) / BASE_AREA_MM2;
	const baseUnit = Math.round(
		p.referencePriceCents * (0.82 + areaFactor * 0.28),
	);
	const tier = resolveTier(baseUnit, p.quantity);
	const qty = p.quantity;
	const subtotal = tier.unitCents * qty;
	const mat = materialSurchargeCents(p.material) * qty;
	const proc = processSurchargeCents(p.process) * qty;
	const sew = sewSurchargeCents(p) * qty;
	const { plate, sample } = plateAndSampleFees(item.materialType);

	return {
		itemId: item.id,
		materialType: item.materialType,
		name: item.name,
		quantity: qty,
		moq: p.moq,
		tierLabel: tier.label,
		unitCents: tier.unitCents,
		subtotalCents: subtotal,
		materialSurchargeCents: mat,
		processSurchargeCents: proc,
		sewSurchargeCents: sew,
		plateFeeCents: plate,
		sampleFeeCents: sample,
		lineTotalCents: subtotal + mat + proc + sew + plate + sample,
	};
}

function resolveSpec(
	materialType: MaterialType,
	specs?: Partial<Record<MaterialType, ProductTypeSpec>>,
): ProductTypeSpec {
	return specs?.[materialType] ?? getCodeProductTypeSpec(materialType);
}

export function computeProjectQuote(
	items: DesignItemRecord[],
	opts?: {
		projectConfirmed?: boolean;
		rush?: boolean;
		productSpecs?: Partial<Record<MaterialType, ProductTypeSpec>>;
	},
): ProjectQuote {
	const itemLines = items.map(computeItemQuoteLine);
	const itemsSubtotalCents = itemLines.reduce(
		(s, l) => s + l.lineTotalCents,
		0,
	);

	const distinctMaterials = new Set(items.map((i) => i.materialType)).size;
	const bundleDiscountPercent =
		distinctMaterials >= 3 ? 8 : distinctMaterials >= 2 ? 5 : 0;
	const bundleDiscountCents = Math.round(
		itemsSubtotalCents * (bundleDiscountPercent / 100),
	);

	const packagingCents = items.length > 1 ? 2500 : 1200;
	const combinedShippingCents = 1800;
	const rushFeeCents = opts?.rush ? 3500 : 0;

	const projectTotalCents =
		itemsSubtotalCents -
		bundleDiscountCents +
		packagingCents +
		combinedShippingCents +
		rushFeeCents;

	const { allCanLock } = computeProjectProductionCheck(
		items.map((i) => ({ id: i.id, params: i.params, content: i.content })),
		opts?.productSpecs,
	);

	const definitionBlocked = items.some((item) =>
		listItemDefinitionGaps(
			item.params,
			item.content,
			resolveSpec(item.materialType, opts?.productSpecs),
		).some((g) => g.side === "customer"),
	);

	let status: QuoteStatus = "auto";
	let lockBlockedReason: string | undefined;
	if (items.length === 0) {
		status = "reference";
		lockBlockedReason = "项目尚无物料";
	} else if (definitionBlocked) {
		status = "partial_pending";
		lockBlockedReason =
			"客户必填内容未齐（Logo、文字、符号等），请先在画板补全后再提交";
	} else if (!allCanLock) {
		status = "partial_pending";
		lockBlockedReason =
			"存在未确认参数或生产/车缝位风险，报价仅供参考，不可锁定为最终价";
	} else if (opts?.projectConfirmed) {
		status = "locked";
	} else {
		status = "confirmed";
	}

	const statusLabels: Record<QuoteStatus, string> = {
		reference: "参考报价",
		auto: "自动报价",
		partial_pending: "部分待确认",
		confirmed: "已确认报价",
		locked: "已锁定报价",
	};

	return {
		status,
		statusLabel: statusLabels[status],
		canLock: allCanLock && status !== "locked",
		lockBlockedReason,
		generatedAt: new Date().toISOString(),
		itemLines,
		fees: {
			bundleDiscountCents,
			bundleDiscountPercent,
			packagingCents,
			combinedShippingCents,
			rushFeeCents,
		},
		itemsSubtotalCents,
		projectTotalCents,
		currency: "USD",
	};
}

export function formatUsd(cents: number): string {
	return `$${(cents / 100).toFixed(2)}`;
}

export interface ProjectQuoteResponse {
	quote: ProjectQuote;
	checks: Record<string, ItemProductionCheck>;
	projectCheckStatus: CheckSeverity;
}

export function buildProjectQuotePayload(
	items: DesignItemRecord[],
	opts?: {
		projectConfirmed?: boolean;
		productSpecs?: Partial<Record<MaterialType, ProductTypeSpec>>;
	},
): ProjectQuoteResponse {
	const { status, itemChecks } = computeProjectProductionCheck(
		items.map((i) => ({
			id: i.id,
			params: i.params,
			content: i.content,
		})),
		opts?.productSpecs,
	);
	return {
		quote: computeProjectQuote(items, opts),
		checks: itemChecks,
		projectCheckStatus: status,
	};
}

export { resolveSpec as resolveProductTypeSpecForQuote };

export function quoteSummaryForHeader(quote: ProjectQuote): string {
	return `${quote.statusLabel} · 项目总价 ${formatUsd(quote.projectTotalCents)}`;
}

/** Legacy drawer labels */
export function itemQuoteDisplayLabels(line: ItemQuoteLine): {
	unitLabel: string;
	lineLabel: string;
	note: string;
} {
	return {
		unitLabel: `${formatUsd(line.unitCents)}/pc（${line.tierLabel}）`,
		lineLabel: `物料小计 ${formatUsd(line.lineTotalCents)}（${line.quantity} pcs，含版费/打样）`,
		note: `材质加价 ${formatUsd(line.materialSurchargeCents)} · 工艺加价 ${formatUsd(line.processSurchargeCents)}`,
	};
}

export interface ItemQuoteSnapshot {
	unitLabel: string;
	lineLabel: string;
	note: string;
}

export function computeQuoteForItem(
	params: DesignItemParams,
	itemMeta?: {
		id: string;
		materialType: MaterialType;
		name: string;
	},
): ItemQuoteSnapshot {
	const line = computeItemQuoteLine({
		id: itemMeta?.id ?? "local",
		materialType: itemMeta?.materialType ?? params.materialType,
		name: itemMeta?.name ?? params.templateName,
		params,
	});
	return itemQuoteDisplayLabels(line);
}
