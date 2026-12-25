/**
 * 全局统一的工艺辅助线颜色与线型标准（均不随成品印制，与客户可编辑打印内容明确区分）。
 * 单一事实来源：画板、配置器、样式详情页、后台空白标预览与图例说明共用。
 */

export const GUIDE_COLORS = {
	/** 缝份（Seam Allowance）：预留车缝/夹缝余量的禁印区域（珊瑚工程红） */
	seam: {
		stroke: "#c2414b",
		strokeDark: "#f08088",
		fill: "rgba(194, 65, 75, 0.11)",
		fillDark: "rgba(240, 128, 136, 0.20)",
		dim: "#b91c1c",
		dasharray: "3 2",
	},
	/** 缝迹（Stitch Line）：缝纫机实际落针走线（工程青蓝，区别于黑色/棕色可印文字与边框） */
	stitch: {
		stroke: "#256389",
		strokeDark: "#6cb4de",
		dasharray: "3.5 2.5",
	},
	/** 折位（Fold Line / Fold Back）：弯折线或折回背面余量（制版琥珀橙） */
	fold: {
		stroke: "#c46d1f",
		strokeDark: "#f0a35e",
		fill: "rgba(196, 109, 31, 0.12)",
		dasharray: "5 2.5",
		creaseDasharray: "4 2.5",
	},
	/** 可见高（Size Pip）：码标对折后露出的可见高度（石板灰蓝） */
	pip: {
		stroke: "#526071",
		strokeDark: "#9fb0c3",
		dasharray: "4 3",
	},
	/** 可印区（Editable Safe Area）：允许排布文字与 Logo 的安全范围（冷灰虚线框） */
	safeArea: {
		stroke: "#7a828c",
		strokeDark: "rgba(226, 232, 240, 0.48)",
		dasharray: "3 2",
	},
} as const;

export type GuideLegendKey = "seam" | "stitch" | "fold" | "pip" | "safeArea";

export interface GuideLegendItem {
	key: GuideLegendKey;
	label: string;
	hint: string;
}

export const GUIDE_LEGEND_ITEMS: readonly GuideLegendItem[] = [
	{
		key: "seam",
		label: "缝份",
		hint: "车缝/夹缝余量区（禁放内容）",
	},
	{
		key: "stitch",
		label: "缝迹",
		hint: "实际落针走线（与缝份不同）",
	},
	{
		key: "fold",
		label: "折位",
		hint: "对折/折回背面位置",
	},
	{
		key: "pip",
		label: "可见高",
		hint: "码标外露高度参考",
	},
	{
		key: "safeArea",
		label: "可印区",
		hint: "虚线框内可放文字/Logo",
	},
] as const;
