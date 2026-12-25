/**
 * 轻量编辑条：规格线稿/实缝切换。
 * 成品尺寸由空白标锁定；换尺寸请回样式库另选。四轴 / 材料 / 车缝位在顶栏与右侧规格只读展示。
 */

import {
	CANVAS_BASE_COLOR_SWATCHES,
	inferBaseColorFromMaterial,
} from "../../../shared/canvas-color-swatches";
import { resolveFixMethodForItem } from "../../../shared/sew-guide-geometry";
import { TEXT_COLOR_SWATCHES } from "../../../shared/text-styles";
import { sewGuideEdgeForFix } from "../../../shared/woven-taxonomy";
import type { MaterialColorOption } from "../../../shared/materials";
import type { DesignItemRecord } from "../../../shared/design";
import type { PreviewRenderMode } from "../../../shared/canvas-ui";
import { Link } from "react-router-dom";

interface LiteEditorBarProps {
	item: DesignItemRecord;
	previewMode: PreviewRenderMode;
	onPreviewModeChange: (mode: PreviewRenderMode) => void;
	showSewGuides?: boolean;
	onShowSewGuidesChange?: (enabled: boolean) => void;
	onBaseColorChange?: (hex: string) => void;
	onBorderFrameChange?: (enabled: boolean) => void;
	onBorderFrameColorChange?: (hex: string) => void;
	materialColors?: readonly MaterialColorOption[];
}

export function LiteEditorBar({
	item,
	previewMode,
	onPreviewModeChange,
	showSewGuides = false,
	onShowSewGuidesChange,
	onBaseColorChange,
	onBorderFrameChange,
	onBorderFrameColorChange,
	materialColors,
}: LiteEditorBarProps) {
	const currentBg = (
		item.content.canvasVisual?.baseColor ??
		inferBaseColorFromMaterial(item.params.material) ??
		(item.materialType === "single_end_care_label" ? "#fafafa" : "#f5f2eb")
	).toLowerCase();
	const hasBorderFrame = Boolean(item.content.canvasVisual?.borderFrame);
	const rawBorderFrameColor = item.content.canvasVisual?.borderFrameColor?.trim();
	const borderFrameColor =
		rawBorderFrameColor && /^#[0-9a-f]{6}$/i.test(rawBorderFrameColor)
			? rawBorderFrameColor
			: "";
	const fixMethod = resolveFixMethodForItem(
		item.materialType,
		item.params.wovenTaxonomy?.fixMethod,
	);
	const hasSewing = sewGuideEdgeForFix(fixMethod) !== "none";
	const mergedSwatches: { value: string; label: string }[] = [
		...CANVAS_BASE_COLOR_SWATCHES,
	];
	for (const color of materialColors ?? []) {
		const swatch = color.swatch?.trim();
		if (!swatch || !/^#[0-9a-f]{6}$/i.test(swatch)) continue;
		if (!mergedSwatches.some((s) => s.value.toLowerCase() === swatch.toLowerCase())) {
			mergedSwatches.push({ value: swatch, label: color.label || swatch });
		}
	}

	return (
		<div className="flex flex-wrap items-center gap-3 border-b border-line bg-linen/40 px-3 py-2 text-[length:var(--text-mark)]">
			<div className="flex rounded-[var(--radius-sm)] border border-line p-0.5">
				{(
					[
						["sewn", "实缝效果"],
						["spec", "规格线稿"],
					] as const
				).map(([id, label]) => (
					<button
						key={id}
						type="button"
						aria-pressed={previewMode === id}
						className={`cursor-pointer rounded-[var(--radius-sm)] px-2.5 py-1 transition-colors ${
							previewMode === id
								? "bg-brick text-paper"
								: "text-brown hover:text-ink"
						}`}
						onClick={() => onPreviewModeChange(id)}
					>
						{label}
					</button>
				))}
			</div>

			{previewMode === "sewn" && hasSewing && onShowSewGuidesChange ? (
				<button
					type="button"
					data-toggle-sew-guides
					aria-pressed={Boolean(showSewGuides)}
					title="在实缝效果中叠加车缝禁印区与车缝位辅助线（默认关闭）"
					onClick={() => onShowSewGuidesChange(!showSewGuides)}
					className={`cursor-pointer rounded-[var(--radius-sm)] border px-2 py-0.5 text-[length:var(--text-mark)] transition-colors ${
						showSewGuides
							? "border-brick bg-brick/10 text-brick"
							: "border-line bg-paper text-brown hover:border-brown"
					}`}
				>
					车缝位辅助
				</button>
			) : null}

			{onBaseColorChange ? (
				<div className="flex flex-wrap items-center gap-1" role="group" aria-label="标面底色">
					<span className="text-brown">底色</span>
					{mergedSwatches.map((swatch) => {
						const active = currentBg === swatch.value.toLowerCase();
						return (
							<button
								key={swatch.value}
								type="button"
								title={swatch.label}
								aria-label={`底色：${swatch.label}`}
								aria-pressed={active}
								onClick={() => onBaseColorChange(swatch.value)}
								className={`h-4 w-4 cursor-pointer rounded-sm border ${
									active
										? "border-brick ring-1 ring-brick"
										: "border-line hover:border-brown"
								}`}
								style={{ backgroundColor: swatch.value }}
							/>
						);
					})}
				</div>
			) : null}

			{onBorderFrameChange ? (
				<div className="flex flex-wrap items-center gap-1.5">
					<button
						type="button"
						aria-pressed={hasBorderFrame}
						title="装饰细边框（会实际织/印在成品上，并非打印范围辅助线）"
						onClick={() => onBorderFrameChange(!hasBorderFrame)}
						className={`cursor-pointer rounded-[var(--radius-sm)] border px-2 py-0.5 text-[length:var(--text-mark)] ${
							hasBorderFrame
								? "border-brick bg-brick/10 text-brick"
								: "border-line bg-paper text-brown hover:border-brown"
						}`}
					>
						细边框
					</button>
					{hasBorderFrame && onBorderFrameColorChange ? (
						<div
							data-border-frame-color-picker
							role="group"
							aria-label="边框颜色"
							className="flex flex-wrap items-center gap-1"
						>
							<span className="text-brown">边框色</span>
							{TEXT_COLOR_SWATCHES.map((s) => {
								const active =
									borderFrameColor.toLowerCase() === s.value.toLowerCase();
								return (
									<button
										key={s.value}
										type="button"
										title={`边框色：${s.label}`}
										aria-label={`边框色：${s.label}`}
										aria-pressed={active}
										onClick={() => onBorderFrameColorChange(s.value)}
										className={`h-4 w-4 cursor-pointer rounded-sm border ${
											active
												? "border-brick ring-1 ring-brick"
												: "border-line hover:border-brown"
										}`}
										style={{ backgroundColor: s.value }}
									/>
								);
							})}
							<input
								type="color"
								aria-label="边框自定义颜色"
								className="h-4 w-6 cursor-pointer border border-line bg-transparent p-0"
								value={borderFrameColor || "#252422"}
								onChange={(e) => onBorderFrameColorChange(e.target.value)}
							/>
							{borderFrameColor ? (
								<button
									type="button"
									onClick={() => onBorderFrameColorChange("")}
									className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-paper px-1.5 py-0.5 text-[11px] text-brown hover:border-brown hover:text-ink"
								>
									跟随标面
								</button>
							) : null}
						</div>
					) : null}
				</div>
			) : null}

			<p className="text-brown/90">
				换尺寸请回{" "}
				<Link to="/styles" className="text-brick underline-offset-2 hover:underline">
					样式库
				</Link>
				另选空白标（当前：
				<span className="tabular-nums text-ink">
					{item.params.templateName || item.name}
				</span>
				）
			</p>
		</div>
	);
}