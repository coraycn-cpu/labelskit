import type {
	DesignItemParams,
	DesignProjectContext,
	RecommendedMaterial,
	StyleDetailExtras,
	StyleDetailPayload,
} from "../../shared/design";
import type { MaterialType, StyleCard } from "./types";
import { catalogMeta, styleSeed } from "./seed";

function parseFinishedSizeMm(
	sizeLabel: string,
): { width: number; height: number } {
	const match = sizeLabel.match(/(\d+)\s*[×x]\s*(\d+)/i);
	if (!match) return { width: 40, height: 60 };
	return { width: Number(match[1]), height: Number(match[2]) };
}

function expandedForFold(
	finished: { width: number; height: number },
	foldMethod: string,
	materialType: MaterialType,
): { width: number; height: number } {
	if (foldMethod.includes("无折") || foldMethod.includes("平标")) {
		return { ...finished };
	}
	if (materialType === "main_label" && foldMethod.includes("对折")) {
		return { width: finished.width, height: finished.height * 2 };
	}
	if (foldMethod.includes("中折") || foldMethod.includes("对折")) {
		return { width: finished.width, height: finished.height * 2 };
	}
	return {
		width: Math.round(finished.width * 1.05),
		height: Math.round(finished.height * 1.05),
	};
}

function defaultProcess(materialType: MaterialType, material: string): string {
	if (materialType === "hangtag") return "四色印刷 · 覆膜（占位）";
	if (material.includes("织唛") || materialType === "main_label") {
		return "高密度织唛 · 锁边";
	}
	if (material.includes("缎面")) return "缎面转印 · 超声波裁切";
	if (material.includes("棉带")) return "棉带印刷 · 对折车缝";
	return "数码转印 · 激光裁切";
}

function defaultLanguages(style: StyleCard): string {
	if (style.name.includes("双语")) return "英文 + 德文";
	if (style.styleTags.includes("sport")) return "英文";
	if (style.styleTags.includes("natural")) return "英文 + 法文";
	return "英文";
}

function defaultSewEdge(style: StyleCard): string {
	if (style.materialType === "hangtag") return "—";
	if (style.defaultSewPlacement.includes("侧缝")) return "上缘 / 折入侧缝";
	if (style.defaultSewPlacement.includes("后领")) return "上缘车缝";
	return "两端夹缝边";
}

function leadTimeFor(style: StyleCard): { min: number; max: number; label: string } {
	if (style.moq >= 150) {
		return { min: 10, max: 14, label: "10–14 天" };
	}
	if (style.styleTags.includes("vintage")) {
		return { min: 12, max: 18, label: "12–18 天" };
	}
	return { min: 7, max: 10, label: "7–10 天" };
}

function pickCompanionStyle(
	materialType: MaterialType,
	styleTags: StyleCard["styleTags"],
	excludeId: string,
): StyleCard | undefined {
	return styleSeed.find(
		(s) =>
			s.status === "published" &&
			s.id !== excludeId &&
			s.materialType === materialType &&
			s.styleTags.some((t) => styleTags.includes(t)),
	);
}

/** Resolve a catalog style to add as a companion material in a project. */
export function findCompanionStyleForProject(
	sourceStyleId: string,
	materialType: MaterialType,
): StyleCard | undefined {
	const source = styleSeed.find((s) => s.id === sourceStyleId);
	if (!source) return undefined;
	const companion = pickCompanionStyle(
		materialType,
		source.styleTags,
		source.id,
	);
	return companion ?? styleSeed.find(
		(s) => s.status === "published" && s.materialType === materialType,
	);
}

function buildRecommended(style: StyleCard): RecommendedMaterial[] {
	const types = style.suiteMaterials ?? [];
	const materialLabels = Object.fromEntries(
		catalogMeta.materialTypes.map((m) => [m.id, m.label]),
	);
	const out: RecommendedMaterial[] = [];

	for (const mt of types) {
		if (mt === style.materialType) continue;
		const companion = pickCompanionStyle(mt, style.styleTags, style.id);
		if (!companion) continue;
		out.push({
			materialType: mt,
			label: materialLabels[mt] ?? mt,
			styleId: companion.id,
			styleName: companion.name,
			reason:
				mt === "hangtag"
					? "吊牌占位，可与当前系列同步品牌信息"
					: "同系列默认搭配，品牌视觉一致",
		});
	}

	return out.slice(0, 4);
}

const MODIFIABLE_BASE = [
	{ id: "logo", label: "Logo" },
	{ id: "brand_name", label: "品牌名" },
	{ id: "composition", label: "成分和尺码" },
	{ id: "language", label: "语言" },
	{ id: "care_symbols", label: "护理符号" },
	{ id: "quantity", label: "数量" },
] as const;

export function buildStyleDetail(style: StyleCard): StyleDetailPayload {
	const finished = parseFinishedSizeMm(style.defaultSize);
	const expanded = expandedForFold(
		finished,
		style.defaultFold,
		style.materialType,
	);
	const lead = leadTimeFor(style);
	const garmentLabels = style.garmentTypes
		.map((g) => catalogMeta.garmentTypes.find((x) => x.id === g)?.label ?? g)
		.join("、");

	const itemDefaults: DesignItemParams = {
		materialType: style.materialType,
		templateId: style.id,
		templateSlug: style.slug,
		templateName: style.name,
		material: style.defaultMaterial,
		finishedWidthMm: finished.width,
		finishedHeightMm: finished.height,
		expandedWidthMm: expanded.width,
		expandedHeightMm: expanded.height,
		foldMethod: style.defaultFold,
		process: defaultProcess(style.materialType, style.defaultMaterial),
		sewPlacement: style.defaultSewPlacement,
		sewEdge: defaultSewEdge(style),
		seamAllowanceMm: style.materialType === "hangtag" ? 0 : 3,
		quantity: style.moq,
		leadTimeDaysMin: lead.min,
		leadTimeDaysMax: lead.max,
		moq: style.moq,
		referencePriceCents: style.referencePriceCents,
		referencePriceNote: "最终价格以数量、工艺和配送配置为准",
		foldLineRatio: 0.5,
		safetyInsetMm: 3,
		sewGuideOffsetMm: 0,
	};

	const projectDefaults: DesignProjectContext = {
		brandName: style.preview.brandMark,
		styleCode: style.slug.toUpperCase().slice(0, 18),
		garmentTypes: style.garmentTypes,
		targetLanguages: defaultLanguages(style).split(/\s*\+\s*/),
		salesMarket: "欧美零售",
		sourceStyleId: style.id,
		sourceStyleName: style.name,
		sourceStyleSlug: style.slug,
	};

	const extras: StyleDetailExtras = {
		applicableGarmentLabel: garmentLabels || "通用服装",
		expandedSizeLabel: `${expanded.width} × ${expanded.height} mm`,
		process: itemDefaults.process,
		defaultLanguages: defaultLanguages(style),
		leadTimeLabel: lead.label,
		previewAspectRatio: finished.width / finished.height,
		modifiableFields: [...MODIFIABLE_BASE],
		recommendedMaterials: buildRecommended(style),
	};

	return {
		styleId: style.id,
		projectDefaults,
		itemDefaults,
		extras,
	};
}