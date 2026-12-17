import type { CanvasElementPanelKind } from "./canvas-element-layout";

/** 画布与图层面板：文字 / 图片 / 预设图标 的轻量区分色（Visual C 色板）。 */
export const CANVAS_ELEMENT_KIND_UI: Record<
	CanvasElementPanelKind,
	{
		/** 选中框 ring（画布元素） */
		selectedRing: string;
		/** 未选中时可选的淡边（缺省字段等） */
		missingOutline: string;
		rowSelected: string;
		rowIdle: string;
		kindBadge: string;
	}
> = {
	text: {
		selectedRing: "ring-1 ring-[color-mix(in_srgb,var(--color-moss)_42%,transparent)]",
		missingOutline:
			"outline outline-1 outline-dashed outline-[color-mix(in_srgb,var(--color-moss)_38%,transparent)]",
		rowSelected:
			"border-[color-mix(in_srgb,var(--color-moss)_35%,var(--color-line))] bg-[color-mix(in_srgb,var(--color-moss)_7%,var(--color-paper))]",
		rowIdle:
			"border-[color-mix(in_srgb,var(--color-moss)_22%,var(--color-line))] bg-paper",
		kindBadge: "text-moss",
	},
	image: {
		selectedRing:
			"ring-1 ring-[color-mix(in_srgb,var(--color-ochre)_48%,transparent)]",
		missingOutline:
			"outline outline-1 outline-dashed outline-[color-mix(in_srgb,var(--color-ochre)_42%,transparent)]",
		rowSelected:
			"border-[color-mix(in_srgb,var(--color-ochre)_38%,var(--color-line))] bg-[color-mix(in_srgb,var(--color-ochre)_8%,var(--color-paper))]",
		rowIdle:
			"border-[color-mix(in_srgb,var(--color-ochre)_24%,var(--color-line))] bg-paper",
		kindBadge: "text-ochre",
	},
	presetIcon: {
		selectedRing:
			"ring-1 ring-[color-mix(in_srgb,var(--color-brick)_40%,transparent)]",
		missingOutline:
			"outline outline-1 outline-dashed outline-[color-mix(in_srgb,var(--color-brick)_36%,transparent)]",
		rowSelected:
			"border-[color-mix(in_srgb,var(--color-brick)_32%,var(--color-line))] bg-[color-mix(in_srgb,var(--color-brick)_7%,var(--color-paper))]",
		rowIdle:
			"border-[color-mix(in_srgb,var(--color-brick)_20%,var(--color-line))] bg-paper",
		kindBadge: "text-brick",
	},
};