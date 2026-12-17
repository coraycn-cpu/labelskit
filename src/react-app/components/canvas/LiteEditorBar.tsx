/**
 * 轻量编辑条：尺寸档（空白标范围内）、规格线稿/实缝切换。
 * 四轴 / 材料 / 车缝位在顶栏与右侧规格只读展示。
 */

import { useMemo } from "react";
import type { DesignItemParams, DesignItemRecord } from "../../../shared/design";
import {
	clampFinishedSize,
	recalcExpandedDimensions,
	withParamDefaults,
} from "../../../shared/item-params";
import type { PreviewRenderMode } from "../../../shared/canvas-ui";

interface LiteEditorBarProps {
	item: DesignItemRecord;
	previewMode: PreviewRenderMode;
	onPreviewModeChange: (mode: PreviewRenderMode) => void;
	onParamsChange: (patch: Partial<DesignItemParams>) => void;
}

export function LiteEditorBar({
	item,
	previewMode,
	onPreviewModeChange,
	onParamsChange,
}: LiteEditorBarProps) {
	const p = withParamDefaults(item.params);

	const sizePresets = useMemo(() => {
		const fromBlank = item.params.blankLabelSizePresets ?? [];
		if (fromBlank.length > 0) return fromBlank;
		return [
			{
				label: `${p.finishedWidthMm}×${p.finishedHeightMm}`,
				widthMm: p.finishedWidthMm,
				heightMm: p.finishedHeightMm,
			},
		];
	}, [item.params.blankLabelSizePresets, p.finishedWidthMm, p.finishedHeightMm]);

	const sizeValue = `${p.finishedWidthMm}×${p.finishedHeightMm}`;
	const sizeChoiceLocked = sizePresets.length <= 1;

	function applySizePreset(raw: string) {
		const [ws, hs] = raw.split("×");
		let widthMm = Number(ws);
		let heightMm = Number(hs);
		if (!Number.isFinite(widthMm) || !Number.isFinite(heightMm)) return;
		const clamped = clampFinishedSize(
			widthMm,
			heightMm,
			item.params.blankLabelSizeBounds,
		);
		widthMm = clamped.widthMm;
		heightMm = clamped.heightMm;
		const expanded = recalcExpandedDimensions({
			...p,
			finishedWidthMm: widthMm,
			finishedHeightMm: heightMm,
		});
		onParamsChange({
			finishedWidthMm: widthMm,
			finishedHeightMm: heightMm,
			expandedWidthMm: expanded.expandedWidthMm,
			expandedHeightMm: expanded.expandedHeightMm,
		});
	}

	return (
		<div className="flex flex-wrap items-end gap-2 border-b border-line bg-linen/40 px-3 py-2 text-[length:var(--text-mark)]">
			<div className="flex rounded-[var(--radius-sm)] border border-line p-0.5">
				{(
					[
						["spec", "规格线稿"],
						["sewn", "实缝效果"],
					] as const
				).map(([id, label]) => (
					<button
						key={id}
						type="button"
						className={`rounded-[var(--radius-sm)] px-2 py-1 ${
							previewMode === id
								? "bg-brick text-paper"
								: "text-brown"
						}`}
						onClick={() => onPreviewModeChange(id)}
					>
						{label}
					</button>
				))}
			</div>

			<label className="flex flex-col gap-0.5">
				<span className="text-brown">成品尺寸档</span>
				<select
					className="min-w-[7rem] border border-line bg-paper px-2 py-1 text-ink disabled:opacity-70"
					value={sizeValue}
					disabled={sizeChoiceLocked}
					onChange={(e) => applySizePreset(e.target.value)}
				>
					{sizePresets.map((s) => {
						const v = `${s.widthMm}×${s.heightMm}`;
						return (
							<option key={v + s.label} value={v}>
								{s.label}
							</option>
						);
					})}
				</select>
			</label>
		</div>
	);
}