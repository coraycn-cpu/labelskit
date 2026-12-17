/**
 * 成衣面料预设 → 洗标成分文案 + 洗涤符号推荐 + 中文护理说明。
 * 对齐 checklist：面料预设带出说明；客户可改。
 */

export interface GarmentFabricPreset {
	id: string;
	label: string;
	composition: string;
	careSymbols: string[];
	/** 默认中文护理全文（可多行） */
	careTextZh: string;
}

export const GARMENT_FABRIC_PRESETS: GarmentFabricPreset[] = [
	{
		id: "cotton_100",
		label: "纯棉",
		composition: "面料：100% 棉",
		careSymbols: [
			"wash_40",
			"bleach_non_chlorine",
			"tumble_low",
			"iron_medium",
			"dryclean_P",
		],
		careTextZh:
			"最高洗涤温度 40℃\n可机洗\n非氯漂白\n低温滚筒烘干\n中温熨烫",
	},
	{
		id: "poly_100",
		label: "纯涤纶",
		composition: "面料：100% 聚酯纤维",
		careSymbols: [
			"wash_30",
			"no_bleach",
			"tumble_low",
			"iron_low",
			"dryclean_P",
		],
		careTextZh:
			"最高洗涤温度 30℃\n不可漂白\n低温滚筒烘干\n低温熨烫",
	},
	{
		id: "linen_100",
		label: "纯亚麻",
		composition: "面料：100% 亚麻",
		careSymbols: [
			"wash_30",
			"no_bleach",
			"line_dry",
			"iron_medium",
			"dryclean_P",
		],
		careTextZh:
			"宜轻柔洗涤\n不可漂白\n悬挂晾干\n可中温熨烫",
	},
	{
		id: "cotton_poly_80_20",
		label: "棉涤混纺 80/20",
		composition: "面料：棉 80% · 聚酯纤维 20%",
		careSymbols: [
			"wash_40",
			"no_bleach",
			"tumble_low",
			"iron_medium",
			"dryclean_P",
		],
		careTextZh:
			"最高洗涤温度 40℃\n不可漂白\n低温滚筒烘干\n中温熨烫",
	},
	{
		id: "wool_blend",
		label: "羊毛混纺",
		composition: "面料：羊毛 70% · 聚酯纤维 30%",
		careSymbols: [
			"hand_wash",
			"no_bleach",
			"lay_flat",
			"iron_low",
			"dryclean_P",
		],
		careTextZh: "建议手洗或干洗\n不可漂白\n平铺晾干\n低温熨烫",
	},
];

export function findGarmentFabricPreset(
	id: string | null | undefined,
): GarmentFabricPreset | undefined {
	if (!id) return undefined;
	return GARMENT_FABRIC_PRESETS.find((p) => p.id === id);
}