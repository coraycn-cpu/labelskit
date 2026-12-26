import type { MaterialType } from "./catalog";
import {
	FIX_METHOD_LABELS,
	INSTALL_PLACEMENT_LABELS,
	WOVEN_FOLD_LABELS,
} from "./woven-taxonomy";
import type {
	DesignItemParams,
	DesignItemRecord,
	DesignProjectContext,
	DesignProjectRecord,
} from "./design";
import type { ItemContent } from "./item-content";
import { withParamDefaults } from "./item-params";
import { formatUsd, type ProjectQuote } from "./quote";
import type { ItemProductionCheck } from "./production-check";

export interface ProductionGuideLines {
	foldLineRatio: number;
	foldLineMmFromTop: number;
	safetyInsetMm: number;
	sewGuideOffsetMm: number;
	seamAllowanceMm: number;
	showOnCustomerPreview: boolean;
	includeOnWorkOrder: boolean;
}

export interface MaterialWorkOrder {
	kind: "material";
	itemId: string;
	materialType: MaterialType;
	title: string;
	brandName: string;
	spec: {
		material: string;
		finishedSizeMm: string;
		expandedSizeMm: string;
		foldMethod: string;
		/** 织唛四轴中文（工厂对单） */
		wovenSpecSummary: string;
		process: string;
		quantity: number;
		leadTimeDays: string;
	};
	sewPlacement: string;
	sewEdge: string;
	productionGuides: ProductionGuideLines;
	contentSummary: string[];
	checkStatus: ItemProductionCheck["status"];
}

export interface ProjectOverviewWorkOrder {
	kind: "project_overview";
	projectId: string;
	projectName: string;
	status: string;
	brandName: string;
	styleCode: string;
	market: string;
	garmentTypes: string[];
	materialCount: number;
	quoteStatus: string;
	projectTotalLabel: string;
	itemTitles: string[];
	notes: string[];
}

export interface WorkOrderBundle {
	generatedAt: string;
	overview: ProjectOverviewWorkOrder;
	materials: MaterialWorkOrder[];
}

export interface DesignExportPackage {
	version: 1;
	exportedAt: string;
	project: DesignProjectRecord;
	items: Array<{
		id: string;
		materialType: MaterialType;
		name: string;
		params: DesignItemParams;
		content: ItemContent;
		workOrderTitle: string;
	}>;
	workOrders: WorkOrderBundle;
	quote: Pick<
		ProjectQuote,
		"status" | "statusLabel" | "projectTotalCents" | "currency"
	>;
}

const MATERIAL_TITLES: Record<MaterialType, string> = {
	double_end_main_label: "两端缝主唛工单",
	single_end_main_label: "单端缝主唛工单",
	single_end_size_label: "单端缝码标工单",
	single_end_care_label: "单端缝洗水标工单",
};

function contentSummary(content: ItemContent): string[] {
	const lines: string[] = [];
	if (content.brandName) lines.push(`品牌：${content.brandName}`);
	if (
		content.logoText?.trim() &&
		content.logoText.trim() !== content.brandName?.trim()
	) {
		lines.push(`主文字：${content.logoText.trim()}`);
	}
	if (content.careSymbols?.length) {
		lines.push(`护理符号：${content.careSymbols.join(" ")}`);
	}
	if (content.composition) lines.push(`成分：${content.composition}`);
	if (content.careTextZh?.trim()) {
		lines.push(`中文护理：${content.careTextZh.trim()}`);
	}
	if (content.sizeLabel) lines.push(`尺码：${content.sizeLabel}`);
	const extraTexts = Object.values(content.textSlotText ?? {})
		.map((s) => s.trim())
		.filter(Boolean);
	if (extraTexts.length) {
		lines.push(`附加文字：${extraTexts.join(" / ")}`);
	}
	const uploadedFiles = (content.paramImages ?? [])
		.map((img) => img.fileName)
		.filter(Boolean);
	if (uploadedFiles.length) {
		lines.push(`上传图片：${uploadedFiles.join("、")}`);
	}
	if (content.canvasVisual?.baseColor) {
		lines.push(`标面底色：${content.canvasVisual.baseColor}`);
	}
	const styledFields = content.textStyles
		? Object.keys(content.textStyles).filter(
				(k) => content.textStyles?.[k as keyof typeof content.textStyles],
			)
		: [];
	if (styledFields.length) {
		lines.push(`文字样式：${styledFields.join("、")}（见导出 JSON textStyles）`);
	}
	if (content.uploadSource) {
		lines.push(
			`上传参考：${content.uploadSource.fileName}（导出工单为设计文件，非原上传件）`,
		);
	}
	return lines;
}

export function buildMaterialWorkOrder(
	item: DesignItemRecord,
	context: DesignProjectContext,
	check?: ItemProductionCheck,
): MaterialWorkOrder {
	const p = withParamDefaults(item.params);
	const guides: ProductionGuideLines = {
		foldLineRatio: p.foldLineRatio,
		foldLineMmFromTop: p.finishedHeightMm * p.foldLineRatio,
		safetyInsetMm: p.safetyInsetMm,
		sewGuideOffsetMm: p.sewGuideOffsetMm,
		seamAllowanceMm: p.seamAllowanceMm,
		showOnCustomerPreview: false,
		includeOnWorkOrder: true,
	};

	const wovenSummary =
		p.wovenSpecSummary ??
		(p.wovenTaxonomy
			? [
					p.material,
					WOVEN_FOLD_LABELS[p.wovenTaxonomy.wovenFoldMethod],
					FIX_METHOD_LABELS[p.wovenTaxonomy.fixMethod],
					INSTALL_PLACEMENT_LABELS[p.wovenTaxonomy.installPlacement],
				].join(" · ")
			: p.foldMethod);

	return {
		kind: "material",
		itemId: item.id,
		materialType: item.materialType,
		title: MATERIAL_TITLES[item.materialType] ?? `${item.name}工单`,
		brandName: context.brandName,
		spec: {
			material: p.material,
			finishedSizeMm: `${p.finishedWidthMm}×${p.finishedHeightMm}`,
			expandedSizeMm: `${p.expandedWidthMm}×${p.expandedHeightMm}`,
			foldMethod: p.foldMethod,
			wovenSpecSummary: wovenSummary,
			process: p.process,
			quantity: p.quantity,
			leadTimeDays: `${p.leadTimeDaysMin}–${p.leadTimeDaysMax}`,
		},
		sewPlacement: p.sewPlacement,
		sewEdge: `${p.sewEdge} · 缝份 ${p.seamAllowanceMm} mm`,
		productionGuides: guides,
		contentSummary: contentSummary(item.content),
		checkStatus: check?.status ?? "ok",
	};
}

export function buildWorkOrderBundle(
	project: DesignProjectRecord,
	items: DesignItemRecord[],
	quote: ProjectQuote,
	checks?: Record<string, ItemProductionCheck>,
): WorkOrderBundle {
	const ctx = project.context;
	const overview: ProjectOverviewWorkOrder = {
		kind: "project_overview",
		projectId: project.id,
		projectName: project.name,
		status: project.status,
		brandName: ctx.brandName,
		styleCode: ctx.styleCode,
		market: ctx.salesMarket,
		garmentTypes: ctx.garmentTypes,
		materialCount: items.length,
		quoteStatus: quote.statusLabel,
		projectTotalLabel: formatUsd(quote.projectTotalCents),
		itemTitles: items.map(
			(i) => MATERIAL_TITLES[i.materialType] ?? i.name,
		),
		notes: [
			"生产辅助线（折线/安全区/车缝边）见各物料工单",
			"MVP 工单交付：随设计导出包一并下发，不接工厂账号",
			...(ctx.contactName?.trim() || ctx.contactInfo?.trim()
				? [
						`客户联系：${[ctx.contactName?.trim(), ctx.contactInfo?.trim()]
							.filter(Boolean)
							.join(" · ")}`,
					]
				: []),
		],
	};

	const materials = items.map((item) =>
		buildMaterialWorkOrder(item, ctx, checks?.[item.id]),
	);

	return {
		generatedAt: new Date().toISOString(),
		overview,
		materials,
	};
}

export function buildDesignExportPackage(
	project: DesignProjectRecord,
	items: DesignItemRecord[],
	quote: ProjectQuote,
	checks?: Record<string, ItemProductionCheck>,
): DesignExportPackage {
	const workOrders = buildWorkOrderBundle(project, items, quote, checks);
	return {
		version: 1,
		exportedAt: new Date().toISOString(),
		project,
		items: items.map((item) => ({
			id: item.id,
			materialType: item.materialType,
			name: item.name,
			params: item.params,
			content: item.content,
			workOrderTitle:
				MATERIAL_TITLES[item.materialType] ?? `${item.name}工单`,
		})),
		workOrders,
		quote: {
			status: quote.status,
			statusLabel: quote.statusLabel,
			projectTotalCents: quote.projectTotalCents,
			currency: quote.currency,
		},
	};
}