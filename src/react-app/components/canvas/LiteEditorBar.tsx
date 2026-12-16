/**
 * 轻量编辑条：尺寸档（空白标范围内）、规格线稿/实缝切换、只读车缝与材料。
 * 非 CAD：不可拖移、不可角点改尺寸、不可拖折线/车缝引导线。
 */

import { useMemo } from "react";
import type { DesignItemParams, DesignItemRecord } from "../../../shared/design";
import type { ItemContent } from "../../../shared/item-content";
import {
	clampFinishedSize,
	recalcExpandedDimensions,
	withParamDefaults,
} from "../../../shared/item-params";
import { isCareLabelType } from "../../../shared/catalog";
import type { PreviewRenderMode } from "../../../shared/canvas-ui";
import type { ProductTypeSpec } from "../../../shared/product-types";
import {
	GARMENT_FABRIC_PRESETS,
	findGarmentFabricPreset,
} from "../../../shared/garment-fabric-presets";

interface LiteEditorBarProps {
	item: DesignItemRecord;
	productSpec: ProductTypeSpec;
	previewMode: PreviewRenderMode;
	onPreviewModeChange: (mode: PreviewRenderMode) => void;
	onParamsChange: (patch: Partial<DesignItemParams>) => void;
	onContentChange: (patch: Partial<ItemContent>) => void;
}

export function LiteEditorBar({
	item,
	productSpec,
	previewMode,
	onPreviewModeChange,
	onParamsChange,
	onContentChange,
}: LiteEditorBarProps) {
	void productSpec;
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

	function applyFabricPreset(id: string) {
		const preset = findGarmentFabricPreset(id);
		if (!preset) return;
		onContentChange({
			composition: preset.composition,
			careSymbols: [...preset.careSymbols],
			garmentFabricPresetId: preset.id,
		});
	}

	const fabricId =
		typeof item.content.garmentFabricPresetId === "string"
			? item.content.garmentFabricPresetId
			: "";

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

			<div className="flex flex-col gap-0.5">
				<span className="text-brown">车缝位置（示意）</span>
				<p className="max-w-[14rem] border border-line bg-paper px-2 py-1 text-ink">
					{p.sewPlacement || "—"}
				</p>
			</div>

			<div className="flex flex-col gap-0.5">
				<span className="text-brown">材料（空白标已定）</span>
				<p className="max-w-[12rem] border border-line bg-paper px-2 py-1 text-ink">
					{p.material || "—"}
				</p>
			</div>

			{isCareLabelType(item.materialType) ? (
				<label className="flex flex-col gap-0.5">
					<span className="text-brown">成衣面料预设</span>
					<select
						className="min-w-[9rem] border border-line bg-paper px-2 py-1 text-ink"
						value={fabricId}
						onChange={(e) => applyFabricPreset(e.target.value)}
					>
						<option value="">选择预设…</option>
						{GARMENT_FABRIC_PRESETS.map((f) => (
							<option key={f.id} value={f.id}>
								{f.label}
							</option>
						))}
					</select>
				</label>
			) : null}

			<p className="ml-auto max-w-md text-brown/80">
				折位/车缝引导线只读；规格由空白标锁定，画布仅改内容与可选尺寸档。
			</p>
		</div>
	);
}