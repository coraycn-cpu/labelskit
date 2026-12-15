/**
 * 轻量编辑条：尺寸档、车缝位、材料观感、洗标面料预设。
 * 非 CAD：可拖移与角点改尺寸；引导线拖拽仍关闭。
 */

import { useMemo } from "react";
import type { DesignItemParams, DesignItemRecord } from "../../../shared/design";
import type { ItemContent } from "../../../shared/item-content";
import {
	inferBaseColorFromMaterial,
	CANVAS_BASE_COLOR_SWATCHES,
} from "../../../shared/canvas-color-swatches";
import {
	recalcExpandedDimensions,
	resolveSewOptionValue,
	withParamDefaults,
} from "../../../shared/item-params";
import { defaultSchemaFor } from "../../../shared/parameter-schemas";
import type { ProductTypeSpec } from "../../../shared/product-types";
import { defaultTemplateSewingSpec } from "../../../shared/sewing-spec";
import {
	GARMENT_FABRIC_PRESETS,
	findGarmentFabricPreset,
} from "../../../shared/garment-fabric-presets";
import { isCareLabelType } from "../../../shared/catalog";
import type { PreviewRenderMode } from "../../../shared/canvas-ui";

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
	const p = withParamDefaults(item.params);
	const schema = defaultSchemaFor(item.materialType);
	const sewOptions =
		schema.fields.find((f) => f.key === "sewPlacement")?.options ?? [];
	const sewSelectValue = resolveSewOptionValue(p.sewPlacement, sewOptions);
	const visual = item.content.canvasVisual ?? {};

	const sizePresets = useMemo(() => {
		const fromSpec = defaultTemplateSewingSpec(item.materialType).sizePresets ?? [];
		const current = `${p.finishedWidthMm}×${p.finishedHeightMm}`;
		const hasCurrent = fromSpec.some(
			(s) => s.widthMm === p.finishedWidthMm && s.heightMm === p.finishedHeightMm,
		);
		if (hasCurrent) return fromSpec;
		return [
			{
				label: `${current}（当前）`,
				widthMm: p.finishedWidthMm,
				heightMm: p.finishedHeightMm,
			},
			...fromSpec,
		];
	}, [item.materialType, p.finishedWidthMm, p.finishedHeightMm]);

	const sizeValue = `${p.finishedWidthMm}×${p.finishedHeightMm}`;

	function applySizePreset(raw: string) {
		const [ws, hs] = raw.split("×");
		const widthMm = Number(ws);
		const heightMm = Number(hs);
		if (!Number.isFinite(widthMm) || !Number.isFinite(heightMm)) return;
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

	function patchMaterial(material: string) {
		onParamsChange({ material });
		const inferred = inferBaseColorFromMaterial(material);
		if (inferred) {
			onContentChange({
				canvasVisual: { ...visual, baseColor: inferred },
			});
		}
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
				<span className="text-brown">尺寸档</span>
				<select
					className="min-w-[7rem] border border-line bg-paper px-2 py-1 text-ink"
					value={sizeValue}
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

			<label className="flex flex-col gap-0.5">
				<span className="text-brown">车缝位置</span>
				<select
					className="min-w-[10rem] border border-line bg-paper px-2 py-1 text-ink"
					value={sewSelectValue}
					onChange={(e) =>
						onParamsChange({
							sewPlacement: e.target.value,
							sewGuideOffsetMm: 0,
						})
					}
				>
					{sewOptions.map((opt) => (
						<option key={opt.value} value={opt.value}>
							{opt.label}
						</option>
					))}
				</select>
			</label>

			<label className="flex flex-col gap-0.5">
				<span className="text-brown">材料观感</span>
				<select
					className="min-w-[8rem] border border-line bg-paper px-2 py-1 text-ink"
					value={p.material}
					onChange={(e) => patchMaterial(e.target.value)}
				>
					{!productSpec.materialPresets.includes(p.material) ? (
						<option value={p.material}>{p.material}</option>
					) : null}
					{productSpec.materialPresets.map((m) => (
						<option key={m} value={m}>
							{m}
						</option>
					))}
				</select>
			</label>

			<div className="flex flex-col gap-0.5">
				<span className="text-brown">底色填充</span>
				<div className="flex flex-wrap gap-1">
					{CANVAS_BASE_COLOR_SWATCHES.map((s) => (
						<button
							key={s.value}
							type="button"
							title={s.label}
							className={`h-5 w-5 rounded-sm border ${
								visual.baseColor === s.value
									? "border-brick ring-1 ring-brick"
									: "border-line"
							}`}
							style={{ backgroundColor: s.value }}
							onClick={() =>
								onContentChange({
									canvasVisual: {
										...visual,
										baseColor: s.value,
									},
								})
							}
						/>
					))}
				</div>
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

			<p className="ml-auto max-w-xs text-brown/80">
				轻量编辑：画布拖移与角点改尺寸；下拉改尺寸档/车缝；折线/车缝线只读。
			</p>
		</div>
	);
}
