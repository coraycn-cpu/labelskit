/**
 * ISO 3758 / GINETEX 洗护符号目录（careSymbols[] 与 care_* 预设图标同源）。
 */

export interface CareSymbolDefinition {
	/** careSymbols 数组键，如 wash_30 */
	id: string;
	/** 预设图标标题、无障碍 */
	label: string;
	/** 符号组芯片文案 */
	chipLabel: string;
	/** MVP 文本字形（画布与 PresetIconGlyph） */
	glyph: string;
}

/** 有序目录：洗 → 漂 → 干 → 熨 → 专业干洗 → 其它 */
export const CARE_SYMBOL_CATALOG: readonly CareSymbolDefinition[] = [
	{
		id: "wash_30",
		label: "洗涤 30°",
		chipLabel: "30°",
		glyph: "30°",
	},
	{
		id: "wash_40",
		label: "洗涤 40°",
		chipLabel: "40°",
		glyph: "40°",
	},
	{
		id: "wash_50",
		label: "洗涤 50°",
		chipLabel: "50°",
		glyph: "50°",
	},
	{
		id: "wash_60",
		label: "洗涤 60°",
		chipLabel: "60°",
		glyph: "60°",
	},
	{
		id: "wash_95",
		label: "洗涤 95°",
		chipLabel: "95°",
		glyph: "95°",
	},
	{ id: "hand_wash", label: "手洗", chipLabel: "手洗", glyph: "手洗" },
	{
		id: "no_wash",
		label: "不可水洗",
		chipLabel: "不可水洗",
		glyph: "✕洗",
	},

	{
		id: "bleach_any",
		label: "可漂白",
		chipLabel: "可漂白",
		glyph: "氯漂",
	},
	{
		id: "bleach_non_chlorine",
		label: "非氯漂",
		chipLabel: "非氯漂",
		glyph: "△漂",
	},
	{
		id: "no_bleach",
		label: "不可漂白",
		chipLabel: "✕漂白",
		glyph: "✕漂",
	},

	{
		id: "tumble_high",
		label: "高温烘干",
		chipLabel: "高温烘干",
		glyph: "烘高",
	},
	{
		id: "tumble_medium",
		label: "中温烘干",
		chipLabel: "中温烘干",
		glyph: "烘中",
	},
	{
		id: "tumble_low",
		label: "低温烘干",
		chipLabel: "低温烘干",
		glyph: "烘干",
	},
	{
		id: "no_tumble",
		label: "不可滚筒烘干",
		chipLabel: "不可烘干",
		glyph: "✕烘",
	},
	{
		id: "line_dry",
		label: "悬挂晾干",
		chipLabel: "晾干",
		glyph: "晾干",
	},
	{
		id: "drip_dry",
		label: "悬挂滴干",
		chipLabel: "滴干",
		glyph: "滴干",
	},
	{
		id: "lay_flat",
		label: "平铺晾干",
		chipLabel: "平铺晾干",
		glyph: "平铺",
	},
	{
		id: "dry_in_shade",
		label: "阴凉处晾干",
		chipLabel: "阴干",
		glyph: "阴干",
	},

	{
		id: "iron_high",
		label: "高温熨烫",
		chipLabel: "高温熨烫",
		glyph: "熨高",
	},
	{
		id: "iron_medium",
		label: "中温熨烫",
		chipLabel: "中温熨烫",
		glyph: "熨中",
	},
	{
		id: "iron_low",
		label: "低温熨烫",
		chipLabel: "低温熨烫",
		glyph: "熨低",
	},
	{
		id: "no_iron",
		label: "不可熨烫",
		chipLabel: "不可熨烫",
		glyph: "✕熨",
	},

	{
		id: "dry_clean",
		label: "干洗",
		chipLabel: "干洗",
		glyph: "干洗",
	},
	{
		id: "dryclean_P",
		label: "干洗 P",
		chipLabel: "干洗 P",
		glyph: "P",
	},
	{
		id: "dryclean_F",
		label: "干洗 F",
		chipLabel: "干洗 F",
		glyph: "F",
	},
	{
		id: "no_dryclean",
		label: "不可干洗",
		chipLabel: "不可干洗",
		glyph: "✕干洗",
	},

	{
		id: "no_wring",
		label: "不可拧干",
		chipLabel: "不可拧干",
		glyph: "✕拧",
	},
];

export const CARE_SYMBOL_LABELS: Record<string, string> = Object.fromEntries(
	CARE_SYMBOL_CATALOG.map((d) => [d.id, d.chipLabel]),
);

export const CARE_SYMBOL_IDS: readonly string[] = CARE_SYMBOL_CATALOG.map(
	(d) => d.id,
);

export type CareSymbolGroup =
	| "wash"
	| "bleach"
	| "dry"
	| "iron"
	| "professional"
	| "other";

/** 粗分类只用于目录组织；互斥规则见 care-validation。 */
export function careSymbolGroup(id: string): CareSymbolGroup {
	if (id.startsWith("wash_") || id === "hand_wash" || id === "no_wash") {
		return "wash";
	}
	if (id.includes("bleach")) return "bleach";
	if (
		id.startsWith("tumble_") ||
		id === "no_tumble" ||
		id === "line_dry" ||
		id === "drip_dry" ||
		id === "lay_flat" ||
		id === "dry_in_shade"
	) {
		return "dry";
	}
	if (id.startsWith("iron_") || id === "no_iron") return "iron";
	if (id.includes("dryclean") || id === "dry_clean") return "professional";
	return "other";
}

const CARE_SYMBOL_ORDER = new Map(
	CARE_SYMBOL_IDS.map((id, index) => [id, index] as const),
);

/** 按标准护理步骤排序，避免自定义点选顺序改变印刷符号惯例。 */
export function normalizeCareSymbolOrder(symbolIds: readonly string[]): string[] {
	return sortCareSymbolOrder([...new Set(symbolIds)]);
}

export function sortCareSymbolOrder(symbolIds: readonly string[]): string[] {
	return [...symbolIds].sort(
		(a, b) =>
			(CARE_SYMBOL_ORDER.get(a) ?? Number.MAX_SAFE_INTEGER) -
			(CARE_SYMBOL_ORDER.get(b) ?? Number.MAX_SAFE_INTEGER),
	);
}

const CARE_BY_ID = new Map(CARE_SYMBOL_CATALOG.map((d) => [d.id, d] as const));

export function findCareSymbolDefinition(
	id: string,
): CareSymbolDefinition | undefined {
	return CARE_BY_ID.get(id);
}

/** careSymbols 键 → canvas-preset-icons 的 care_* id */
export function careSymbolPresetIconId(symbolId: string): string {
	return `care_${symbolId}`;
}

export function carePresetIconDefinitions(): Array<{
	id: string;
	label: string;
	glyph: string;
}> {
	return CARE_SYMBOL_CATALOG.map((d) => ({
		id: careSymbolPresetIconId(d.id),
		label: d.label,
		glyph: d.glyph,
	}));
}