import {
	useEffect,
	useRef,
	useState,
	type CSSProperties,
} from "react";
import type { DesignItemParams, DesignItemRecord } from "../../../shared/design";
import {
	CANVAS_PX_PER_MM,
	CANVAS_RULER_PX,
	type CanvasItemPosition,
	type CanvasViewMode,
	type PreviewRenderMode,
} from "../../../shared/canvas-ui";
import { SpecAnnotationOverlay } from "./SpecAnnotationOverlay";
import type { ItemContent } from "../../../shared/item-content";
import { CARE_SYMBOL_LABELS } from "../../../shared/item-content";
import {
	MAX_SEAM_ALLOWANCE_MM,
	recalcExpandedDimensions,
	resolveSewOptionValue,
	sewPlacementFromGuide,
	withParamDefaults,
} from "../../../shared/item-params";
import { defaultSchemaFor } from "../../../shared/parameter-schemas";
import {
	CANVAS_BASE_COLOR_SWATCHES,
	inferBaseColorFromMaterial,
	isDarkBaseColor,
} from "../../../shared/canvas-color-swatches";
import {
	effectiveCareSymbols,
	effectiveContentText,
	missingCustomerFieldCodes,
} from "../../../shared/item-definition";
import { resolveCanvasPreviewImages } from "../../../shared/param-images";
import type { ProductTypeSpec } from "../../../shared/product-types";
import { getProductTypeSpec } from "../../../shared/product-types";
import {
	resolveTextStyle,
	textStyleToCss,
	type TextStyle,
	type TextStyleField,
} from "../../../shared/text-styles";
import { canvasContentPolicy } from "../../../shared/customer-canvas-policy";
import { deriveEditableRegionMm } from "../../../shared/canvas-editable-region";
import { suiteLayoutOffsetMm } from "../../lib/canvas-ui-storage";
import { TextStyleControls } from "./TextStyleControls";

interface ViewportProps {
	items: DesignItemRecord[];
	viewMode: CanvasViewMode;
	selectedItemId: string | null;
	showGrid: boolean;
	showDimensions: boolean;
	zoom: number;
	panX: number;
	panY: number;
	/** CAD：可拖折线/车缝引导线（轻量编辑保持 false） */
	editableGuides: boolean;
	/** 轻量编辑：允许拖移物料与角点改成品尺寸；折线/车缝引导线仍只读 */
	liteMode?: boolean;
	previewMode?: PreviewRenderMode;
	itemPositions: Record<string, CanvasItemPosition>;
	onViewportChange: (next: {
		zoom?: number;
		panX?: number;
		panY?: number;
	}) => void;
	onSelectItem: (itemId: string) => void;
	onItemPositionChange: (itemId: string, pos: CanvasItemPosition) => void;
	onItemParamsChange: (
		itemId: string,
		patch: Partial<DesignItemParams>,
	) => void;
	onItemContentChange: (
		itemId: string,
		patch: Partial<ItemContent>,
	) => void;
	resolveProductTypeSpec?: (materialType: DesignItemRecord["materialType"]) => ProductTypeSpec;
}

type ResizeEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

function mmToPx(mm: number): number {
	return mm * CANVAS_PX_PER_MM;
}

function hasFoldLine(foldMethod: string): boolean {
	return /中折|对折/.test(foldMethod) && !/两端折|端折/.test(foldMethod);
}

function hasEndFoldZones(
	foldMethod: string,
	materialType: DesignItemRecord["materialType"],
): boolean {
	return (
		materialType === "double_end_main_label" &&
		/两端折|端折/.test(foldMethod)
	);
}

export function MmCanvasViewport({
	items,
	viewMode,
	selectedItemId,
	showGrid,
	showDimensions,
	zoom,
	panX,
	panY,
	editableGuides,
	liteMode = true,
	previewMode = "sewn",
	itemPositions,
	onViewportChange,
	onSelectItem,
	onItemPositionChange,
	onItemParamsChange,
	onItemContentChange,
	resolveProductTypeSpec,
}: ViewportProps) {
	const specFor = (materialType: DesignItemRecord["materialType"]) =>
		resolveProductTypeSpec?.(materialType) ??
		getProductTypeSpec(materialType);
	const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(
		null,
	);
	const surfaceRef = useRef<HTMLDivElement | null>(null);
	const [isPanning, setIsPanning] = useState(false);

	useEffect(() => {
		const el = surfaceRef.current;
		if (!el) return;
		const onWheelNative = (e: WheelEvent) => {
			e.preventDefault();
			const delta = e.deltaY > 0 ? -0.08 : 0.08;
			const nextZoom = Math.min(3, Math.max(0.35, zoom + delta * zoom));
			onViewportChange({ zoom: nextZoom });
		};
		el.addEventListener("wheel", onWheelNative, { passive: false });
		return () => el.removeEventListener("wheel", onWheelNative);
	}, [zoom, onViewportChange]);

	const onPointerDown = (e: React.PointerEvent) => {
		if (e.button !== 0 && e.button !== 1) return;
		const target = e.target as HTMLElement;
		// 材质浮层 / 文字样式条 / 标注等 chrome 不启动平移，也不抢物料命中
		if (target.closest("[data-canvas-item]")) return;
		if (target.closest("[data-canvas-chrome]")) return;
		if (target.closest("[data-guide-handle]")) return;
		if (target.closest("[data-resize-handle]")) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		dragRef.current = { x: e.clientX, y: e.clientY, panX, panY };
		setIsPanning(true);
	};

	const onPointerMove = (e: React.PointerEvent) => {
		const drag = dragRef.current;
		if (!drag) return;
		onViewportChange({
			panX: drag.panX + (e.clientX - drag.x),
			panY: drag.panY + (e.clientY - drag.y),
		});
	};

	const onPointerUp = (e: React.PointerEvent) => {
		dragRef.current = null;
		setIsPanning(false);
		try {
			e.currentTarget.releasePointerCapture(e.pointerId);
		} catch {
			/* ignore */
		}
	};

	const worldW = 280;
	const worldH = 220;

	const gridStyle = showGrid
		? {
				backgroundImage: `
          linear-gradient(to right, color-mix(in srgb, var(--color-line) 55%, transparent) 1px, transparent 1px),
          linear-gradient(to bottom, color-mix(in srgb, var(--color-line) 55%, transparent) 1px, transparent 1px),
          linear-gradient(to right, color-mix(in srgb, var(--color-brown) 35%, transparent) 1px, transparent 1px),
          linear-gradient(to bottom, color-mix(in srgb, var(--color-brown) 35%, transparent) 1px, transparent 1px)
        `,
				backgroundSize: `
          ${mmToPx(5) * zoom}px ${mmToPx(5) * zoom}px,
          ${mmToPx(5) * zoom}px ${mmToPx(5) * zoom}px,
          ${mmToPx(25) * zoom}px ${mmToPx(25) * zoom}px,
          ${mmToPx(25) * zoom}px ${mmToPx(25) * zoom}px
        `,
				backgroundPosition: `${panX + CANVAS_RULER_PX}px ${panY + CANVAS_RULER_PX}px`,
			}
		: undefined;

	return (
		<div className="relative isolate min-h-[420px] flex-1 overflow-hidden bg-paper">
			{/* Rulers live inside the content column (above canvas, clear of side rails). */}
			<div
				className="pointer-events-none absolute left-0 top-0 z-20 border-b border-r border-line bg-linen"
				style={{ width: CANVAS_RULER_PX, height: CANVAS_RULER_PX }}
				aria-hidden
			/>
			<div
				className="pointer-events-none absolute right-0 top-0 z-20 border-b border-line bg-linen/95"
				style={{ left: CANVAS_RULER_PX, height: CANVAS_RULER_PX }}
				aria-hidden
			>
				<HorizontalRuler zoom={zoom} panX={panX} widthMm={worldW} />
			</div>
			<div
				className="pointer-events-none absolute bottom-0 left-0 z-20 border-r border-line bg-linen/95"
				style={{ top: CANVAS_RULER_PX, width: CANVAS_RULER_PX }}
				aria-hidden
			>
				<VerticalRuler zoom={zoom} panY={panY} heightMm={worldH} />
			</div>
			<div
				ref={surfaceRef}
				role="application"
				aria-label="毫米画板"
				className={`absolute touch-none overflow-hidden bg-paper ${isPanning ? "cursor-grabbing" : "cursor-grab"}`}
				style={{
					top: CANVAS_RULER_PX,
					left: CANVAS_RULER_PX,
					right: 0,
					bottom: 0,
					...gridStyle,
				}}
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={onPointerUp}
				onPointerCancel={onPointerUp}
			>
				<div
					className="absolute origin-top-left"
					style={{
						transform: `translate(${panX}px, ${panY}px) scale(${zoom})`,
					}}
				>
					{items.map((item, index) => {
						const fallback = suiteLayoutOffsetMm(index);
						const stored = itemPositions[item.id];
						const pos = stored ?? {
							xMm: fallback.x,
							yMm: fallback.y,
						};
						const selected = item.id === selectedItemId;
						const showGuides = viewMode === "item" || selected;
						const cadEditable =
							!liteMode &&
							editableGuides &&
							selected &&
							showGuides;
						const frameEditable = selected && showGuides && cadEditable;
						const dimmed =
							viewMode === "item" &&
							!selected &&
							items.length > 1;
						return (
							<div
								key={item.id}
								className="absolute"
								style={{
									left: mmToPx(pos.xMm),
									top: mmToPx(pos.yMm),
									// 选中置顶，避免材质浮层/叠影抢走其它物料点选
									zIndex: selected ? 40 : dimmed ? 10 : 20,
								}}
							>
								{cadEditable ? (
									<CanvasItemToolbar
										item={item}
										productSpec={specFor(item.materialType)}
										onParamsChange={(patch) =>
											onItemParamsChange(item.id, patch)
										}
										onContentChange={(patch) =>
											onItemContentChange(item.id, patch)
										}
									/>
								) : null}
								<CanvasLabelItem
									item={item}
									zoom={zoom}
									originMm={pos}
									productSpec={specFor(item.materialType)}
									selected={selected}
									showGuides={showGuides}
									guidesEditable={cadEditable}
									frameEditable={frameEditable}
									liteMode={liteMode}
									previewMode={previewMode}
									showDimensions={showDimensions}
									dimmed={dimmed}
									onSelect={() => onSelectItem(item.id)}
									onMove={(next) =>
										onItemPositionChange(item.id, next)
									}
									onParamsChange={(patch) =>
										onItemParamsChange(item.id, patch)
									}
									onContentChange={(patch) =>
										onItemContentChange(item.id, patch)
									}
								/>
							</div>
						);
					})}
				</div>
			</div>
		</div>
	);
}

function HorizontalRuler({
	zoom,
	panX,
	widthMm,
}: {
	zoom: number;
	panX: number;
	widthMm: number;
}) {
	const ticks: number[] = [];
	for (let mm = 0; mm <= widthMm; mm += 5) ticks.push(mm);
	return (
		<div
			className="relative h-full w-full overflow-hidden text-[10px] text-brown"
			aria-hidden
		>
			<div
				className="absolute top-0 h-full"
				style={{
					transform: `translateX(${panX}px) scaleX(${zoom})`,
					transformOrigin: "0 0",
					width: mmToPx(widthMm),
				}}
			>
				{ticks.map((mm) => (
					<div
						key={mm}
						className="absolute bottom-0 border-l border-brown/40"
						style={{
							left: mmToPx(mm),
							height: mm % 25 === 0 ? 14 : 7,
						}}
					>
						{mm % 25 === 0 ? (
							<span className="absolute top-0.5 left-0.5 whitespace-nowrap">
								{mm}
							</span>
						) : null}
					</div>
				))}
			</div>
		</div>
	);
}

function VerticalRuler({
	zoom,
	panY,
	heightMm,
}: {
	zoom: number;
	panY: number;
	heightMm: number;
}) {
	const ticks: number[] = [];
	for (let mm = 0; mm <= heightMm; mm += 5) ticks.push(mm);
	return (
		<div
			className="relative h-full w-full overflow-hidden text-[10px] text-brown"
			aria-hidden
		>
			<div
				className="absolute left-0 top-0 w-full"
				style={{
					transform: `translateY(${panY}px) scaleY(${zoom})`,
					transformOrigin: "0 0",
					height: mmToPx(heightMm),
				}}
			>
				{ticks.map((mm) => (
					<div
						key={mm}
						className="absolute left-0 border-t border-brown/40"
						style={{
							top: mmToPx(mm),
							width: mm % 25 === 0 ? 14 : 7,
						}}
					>
						{mm % 25 === 0 ? (
							<span
								className="absolute top-0.5 whitespace-nowrap"
								style={{ left: 16 }}
							>
								{mm}
							</span>
						) : null}
					</div>
				))}
			</div>
		</div>
	);
}

function CanvasItemToolbar({
	item,
	productSpec,
	onParamsChange,
	onContentChange,
}: {
	item: DesignItemRecord;
	productSpec: ProductTypeSpec;
	onParamsChange: (patch: Partial<DesignItemParams>) => void;
	onContentChange: (patch: Partial<ItemContent>) => void;
}) {
	const p = withParamDefaults(item.params);
	const spec = productSpec;
	const schema = defaultSchemaFor(item.materialType);
	const foldOptions =
		schema.fields.find((f) => f.key === "foldMethod")?.options ?? [];
	const sewOptions =
		schema.fields.find((f) => f.key === "sewPlacement")?.options ?? [];
	const visual = item.content.canvasVisual ?? {};
	const mt = item.materialType;

	function patchVisual(patch: NonNullable<ItemContent["canvasVisual"]>) {
		onContentChange({
			canvasVisual: { ...visual, ...patch },
		});
	}

	function patchWithFold(foldMethod: string) {
		const expanded = recalcExpandedDimensions({
			...p,
			foldMethod,
		});
		onParamsChange({
			foldMethod,
			expandedWidthMm: expanded.expandedWidthMm,
			expandedHeightMm: expanded.expandedHeightMm,
		});
	}

	function patchMaterial(material: string) {
		onParamsChange({ material });
		const inferred = inferBaseColorFromMaterial(material);
		if (inferred) {
			patchVisual({ baseColor: inferred });
		}
	}

	const sewSelectValue = resolveSewOptionValue(p.sewPlacement, sewOptions);

	useEffect(() => {
		if (visual.baseColor) return;
		const inferred = inferBaseColorFromMaterial(p.material);
		if (!inferred) return;
		patchVisual({ baseColor: inferred });
		// 仅在缺省底色时按材质补一次，避免覆盖用户色卡
		// eslint-disable-next-line react-hooks/exhaustive-deps -- mount / material 缺色时同步
	}, [p.material, visual.baseColor]);

	return (
		<div
			data-canvas-chrome="item-toolbar"
			className="pointer-events-none absolute bottom-full left-0 z-20 mb-1 flex max-w-[min(280px,90vw)] flex-col gap-1 rounded-[var(--radius-sm)] border border-line bg-paper p-2 text-[10px] text-brown shadow-sm [&_button]:pointer-events-auto [&_input]:pointer-events-auto [&_label]:pointer-events-auto [&_select]:pointer-events-auto"
			onClick={(e) => e.stopPropagation()}
			onPointerDown={(e) => e.stopPropagation()}
		>
			<label className="flex flex-col gap-0.5">
				<span>材质（画布）</span>
				<select
					className="border border-line bg-linen px-1 py-0.5 text-ink"
					value={p.material}
					onChange={(e) => patchMaterial(e.target.value)}
				>
					{!spec.materialPresets.includes(p.material) ? (
						<option value={p.material}>{p.material}</option>
					) : null}
					{spec.materialPresets.map((m) => (
						<option key={m} value={m}>
							{m}
						</option>
					))}
				</select>
			</label>
			<div className="grid grid-cols-2 gap-1">
				<label className="flex flex-col gap-0.5">
					<span>折法</span>
					<select
						className="border border-line bg-linen px-1 py-0.5 text-ink"
						value={p.foldMethod}
						onChange={(e) => patchWithFold(e.target.value)}
					>
						{foldOptions.map((opt) => (
							<option key={opt.value} value={opt.value}>
								{opt.label}
							</option>
						))}
					</select>
				</label>
				<label className="flex flex-col gap-0.5">
					<span>车缝位</span>
					<select
						className="border border-line bg-linen px-1 py-0.5 text-ink"
						value={sewSelectValue}
						onChange={(e) =>
							onParamsChange({
								sewPlacement: sewPlacementFromGuide(
									e.target.value,
									p.sewGuideOffsetMm,
								),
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
			</div>
			<div className="grid grid-cols-2 gap-1">
				<label className="flex flex-col gap-0.5">
					<span>缝份 mm</span>
					<input
						type="number"
						min={0}
						max={MAX_SEAM_ALLOWANCE_MM}
						step={0.5}
						className="border border-line bg-linen px-1 py-0.5 text-ink"
						value={p.seamAllowanceMm}
						onChange={(e) =>
							onParamsChange({
								seamAllowanceMm: Math.min(
									MAX_SEAM_ALLOWANCE_MM,
									Math.max(0, Number(e.target.value) || 0),
								),
							})
						}
					/>
				</label>
				<label className="flex flex-col gap-0.5">
					<span>安全区 mm</span>
					<input
						type="number"
						min={1}
						max={8}
						step={0.5}
						className="border border-line bg-linen px-1 py-0.5 text-ink"
						value={p.safetyInsetMm}
						onChange={(e) =>
							onParamsChange({
								safetyInsetMm: Math.max(
									1,
									Number(e.target.value) || 1,
								),
							})
						}
					/>
				</label>
			</div>
			{mt === "double_end_main_label" ||
			mt === "single_end_main_label" ||
			mt === "single_end_size_label" ||
			mt === "single_end_care_label" ? (
				<div className="flex flex-wrap items-center gap-1">
					<span>底色</span>
					{CANVAS_BASE_COLOR_SWATCHES.map((s) => (
						<button
							key={s.value}
							type="button"
							title={s.label}
							className={`h-4 w-4 rounded-sm border ${visual.baseColor === s.value ? "border-brick ring-1 ring-brick" : "border-line"}`}
							style={{ backgroundColor: s.value }}
							onClick={() => patchVisual({ baseColor: s.value })}
						/>
					))}
				</div>
			) : null}
		</div>
	);
}

function CanvasLabelItem({
	item,
	zoom,
	originMm,
	productSpec,
	selected,
	showGuides,
	guidesEditable,
	frameEditable,
	liteMode,
	previewMode,
	showDimensions,
	dimmed,
	onSelect,
	onMove,
	onParamsChange,
	onContentChange,
}: {
	item: DesignItemRecord;
	zoom: number;
	originMm: CanvasItemPosition;
	productSpec: ProductTypeSpec;
	selected: boolean;
	showGuides: boolean;
	guidesEditable: boolean;
	frameEditable: boolean;
	liteMode: boolean;
	previewMode: PreviewRenderMode;
	showDimensions: boolean;
	dimmed: boolean;
	onSelect: () => void;
	onMove: (next: CanvasItemPosition) => void;
	onParamsChange: (patch: Partial<DesignItemParams>) => void;
	onContentChange: (patch: Partial<ItemContent>) => void;
}) {
	const [selectedTextField, setSelectedTextField] =
		useState<TextStyleField | null>(null);
	const p = withParamDefaults(item.params);
	const bounds = productSpec.dimensionBounds;
	const w = p.finishedWidthMm;
	const h = p.finishedHeightMm;
	const editableRegion = deriveEditableRegionMm(item.materialType, item.params);
	const visual = item.content.canvasVisual ?? {};

	const allowContentEdit = selected && (guidesEditable || liteMode);

	useEffect(() => {
		if (!allowContentEdit) setSelectedTextField(null);
	}, [allowContentEdit]);
	const previewImages = resolveCanvasPreviewImages(item.content, productSpec, {
		material: p.material,
		baseColorHex: visual.baseColor,
	});
	const labelBg =
		visual.baseColor ??
		inferBaseColorFromMaterial(p.material) ??
		(item.materialType === "single_end_care_label" ? "#fafafa" : "#f5f2eb");
	const darkLabel = isDarkBaseColor(labelBg);
	/** 实缝预览：材料色 + 织纹示意填充（无上传图时也有观感） */
	const weaveFill =
		previewMode === "sewn"
			? [
					`repeating-linear-gradient(90deg, color-mix(in srgb, ${labelBg} 88%, #000) 0 1px, transparent 1px 3px)`,
					`repeating-linear-gradient(0deg, color-mix(in srgb, ${labelBg} 92%, #fff) 0 1px, transparent 1px 4px)`,
				].join(", ")
			: null;
	const labelBgStyle: CSSProperties = {
		backgroundColor: labelBg,
	};
	if (previewImages.materialTextureUrl) {
		labelBgStyle.backgroundImage = [
			weaveFill,
			`url(${previewImages.materialTextureUrl})`,
		]
			.filter(Boolean)
			.join(", ");
		labelBgStyle.backgroundSize = "auto, cover";
		labelBgStyle.backgroundPosition = "center";
	} else if (weaveFill) {
		labelBgStyle.backgroundImage = weaveFill;
	}
	if (previewImages.colorSwatchUrl) {
		labelBgStyle.boxShadow = `inset 0 0 0 9999px color-mix(in srgb, ${labelBg} 55%, transparent)`;
		labelBgStyle.backgroundImage = [
			weaveFill,
			previewImages.materialTextureUrl
				? `url(${previewImages.materialTextureUrl})`
				: null,
			`url(${previewImages.colorSwatchUrl})`,
		]
			.filter(Boolean)
			.join(", ");
		labelBgStyle.backgroundSize = previewImages.materialTextureUrl
			? "auto, cover, cover"
			: "auto, cover";
	}

	const pxPerMm = CANVAS_PX_PER_MM * Math.max(zoom, 0.01);

	const startGuideDrag = (
		e: React.PointerEvent,
		kind: "fold" | "sew",
	) => {
		if (!guidesEditable) return;
		e.stopPropagation();
		e.preventDefault();
		const el = e.currentTarget as HTMLElement;
		el.setPointerCapture(e.pointerId);
		const rect = el.parentElement?.getBoundingClientRect();
		if (!rect) return;

		const onMovePtr = (ev: PointerEvent) => {
			const localY = (ev.clientY - rect.top) / pxPerMm;
			if (kind === "fold") {
				const ratio = Math.min(0.85, Math.max(0.15, localY / h));
				onParamsChange({ foldLineRatio: ratio });
			} else {
				const offset = Math.min(h * 0.4, Math.max(0, localY));
				onParamsChange({ sewGuideOffsetMm: offset });
			}
		};

		const onUp = () => {
			el.releasePointerCapture(e.pointerId);
			window.removeEventListener("pointermove", onMovePtr);
			window.removeEventListener("pointerup", onUp);
		};

		window.addEventListener("pointermove", onMovePtr);
		window.addEventListener("pointerup", onUp);
	};

	const startResize = (e: React.PointerEvent, edge: ResizeEdge) => {
		if (!frameEditable) return;
		e.stopPropagation();
		e.preventDefault();
		const startX = e.clientX;
		const startY = e.clientY;
		const startW = w;
		const startH = h;
		const originX = originMm.xMm;
		const originY = originMm.yMm;
		const clampW = (v: number) =>
			Math.min(
				bounds.finishedWidthMm.max,
				Math.max(bounds.finishedWidthMm.min, v),
			);
		const clampH = (v: number) =>
			Math.min(
				bounds.finishedHeightMm.max,
				Math.max(bounds.finishedHeightMm.min, v),
			);

		const onMovePtr = (ev: PointerEvent) => {
			const dx = (ev.clientX - startX) / pxPerMm;
			const dy = (ev.clientY - startY) / pxPerMm;
			let nextW = startW;
			let nextH = startH;
			let nextX = originX;
			let nextY = originY;
			if (edge.includes("e")) {
				nextW = clampW(startW + dx);
			}
			if (edge.includes("w")) {
				nextW = clampW(startW - dx);
				nextX = originX + (startW - nextW);
			}
			if (edge.includes("s")) {
				nextH = clampH(startH + dy);
			}
			if (edge.includes("n")) {
				nextH = clampH(startH - dy);
				nextY = originY + (startH - nextH);
			}
			const finishedWidthMm = Math.round(nextW * 10) / 10;
			const finishedHeightMm = Math.round(nextH * 10) / 10;
			const expanded = recalcExpandedDimensions({
				...p,
				finishedWidthMm,
				finishedHeightMm,
			});
			if (nextX !== originX || nextY !== originY) {
				onMove({
					xMm: Math.round(nextX * 10) / 10,
					yMm: Math.round(nextY * 10) / 10,
				});
			}
			onParamsChange({
				finishedWidthMm,
				finishedHeightMm,
				expandedWidthMm: expanded.expandedWidthMm,
				expandedHeightMm: expanded.expandedHeightMm,
			});
		};

		const onUp = () => {
			window.removeEventListener("pointermove", onMovePtr);
			window.removeEventListener("pointerup", onUp);
		};

		window.addEventListener("pointermove", onMovePtr);
		window.addEventListener("pointerup", onUp);
	};

	const startMoveDrag = (e: React.PointerEvent) => {
		const target = e.target as HTMLElement;
		if (target.closest("[data-resize-handle]")) return;
		if (target.closest("[data-guide-handle]")) return;
		if (target.closest("[data-canvas-chrome]")) return;
		if (target.closest("[data-text-style-toolbar]")) return;
		// 文案/符号就地编辑区不启动拖移，其余命中区可点选并拖移
		if (target.closest("input, textarea, select, button")) {
			onSelect();
			return;
		}
		e.stopPropagation();
		e.preventDefault();
		onSelect();
		if (!frameEditable) return;
		const startX = e.clientX;
		const startY = e.clientY;
		const originX = originMm.xMm;
		const originY = originMm.yMm;
		let moved = false;

		const onMovePtr = (ev: PointerEvent) => {
			const dxMm = (ev.clientX - startX) / pxPerMm;
			const dyMm = (ev.clientY - startY) / pxPerMm;
			if (!moved && Math.hypot(dxMm, dyMm) < 0.4) return;
			moved = true;
			onMove({
				xMm: Math.round((originX + dxMm) * 10) / 10,
				yMm: Math.round((originY + dyMm) * 10) / 10,
			});
		};

		const onUp = () => {
			window.removeEventListener("pointermove", onMovePtr);
			window.removeEventListener("pointerup", onUp);
		};

		window.addEventListener("pointermove", onMovePtr);
		window.addEventListener("pointerup", onUp);
	};

	const handleClass =
		"absolute z-30 box-border border border-brick bg-paper shadow-sm";

	const activeTextStyle =
		selectedTextField != null
			? resolveTextStyle(
					item.content.textStyles,
					item.content.companyPresetContent?.textStyles,
					selectedTextField,
				)
			: null;

	function patchTextStyle(field: TextStyleField, patch: TextStyle) {
		onContentChange({
			textStyles: {
				[field]: patch,
			},
		});
	}

	const dimLabel = `${Number(w.toFixed(1))}×${Number(h.toFixed(1))} mm`;

	return (
		<div className="relative">
			{allowContentEdit && selectedTextField && activeTextStyle ? (
				<div
					data-canvas-chrome="text-style"
					data-text-style-toolbar
					className="pointer-events-none absolute bottom-full left-0 z-40 mb-1 min-w-[min(260px,90vw)] rounded-[var(--radius-sm)] border border-line bg-paper p-2 shadow-sm [&_button]:pointer-events-auto [&_input]:pointer-events-auto [&_label]:pointer-events-auto [&_select]:pointer-events-auto"
					onClick={(e) => e.stopPropagation()}
					onPointerDown={(e) => e.stopPropagation()}
				>
					<TextStyleControls
						field={selectedTextField}
						style={activeTextStyle}
						onChange={(patch) =>
							patchTextStyle(selectedTextField, patch)
						}
						compact
						showFieldLabel
					/>
				</div>
			) : null}
		<div
			role="button"
			tabIndex={0}
			data-canvas-item
			aria-label={`${item.name} ${dimLabel}`}
			onClick={(e) => {
				e.stopPropagation();
				onSelect();
				setSelectedTextField(null);
			}}
			onKeyDown={(e) => {
				const target = e.target as HTMLElement;
				if (target.closest("input, textarea, select, button")) return;
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					onSelect();
				}
			}}
			onPointerDown={startMoveDrag}
			className={`relative block border-2 p-0 text-left ${frameEditable ? "cursor-move" : "cursor-pointer"} ${selected ? "border-brick ring-2 ring-brick/30" : "border-ink/80 hover:border-brick"} ${dimmed ? "opacity-40" : ""} ${visual.surfaceFinish === "哑膜" ? "shadow-inner" : ""} ${darkLabel ? "text-paper" : "text-ink"}`}
			style={{
				width: mmToPx(w),
				height: mmToPx(h),
				...labelBgStyle,
				borderRadius: 0,
				color: darkLabel ? "#f5f2eb" : undefined,
			}}
		>
			<SpecAnnotationOverlay
				params={item.params}
				visible={selected && previewMode === "spec"}
			/>
			{showDimensions ? (
				<span
					data-canvas-chrome="dimension"
					className="pointer-events-none absolute top-0 left-full z-30 ml-1.5 whitespace-nowrap rounded-sm border border-line bg-paper/95 px-1.5 py-0.5 text-[10px] tabular-nums text-brown shadow-sm"
					aria-hidden
				>
					{dimLabel}
				</span>
			) : null}
			{showGuides ? (
				<div
					className="pointer-events-none absolute border-2 border-dashed border-ochre/90"
					style={{
						left: mmToPx(editableRegion.left),
						top: mmToPx(editableRegion.top),
						width: mmToPx(editableRegion.width),
						height: mmToPx(editableRegion.height),
					}}
					aria-label={`可编辑区 ${editableRegion.width.toFixed(1)}×${editableRegion.height.toFixed(1)} mm`}
				>
					<span
						className={`absolute -top-3 left-0 text-[7px] tracking-wide ${darkLabel ? "text-paper/70" : "text-ochre"}`}
					>
						可编辑区
					</span>
				</div>
			) : null}
			{showGuides && previewMode === "sewn" ? (
				<>
					{hasEndFoldZones(p.foldMethod, item.materialType) &&
					(p.foldBackMm ?? 0) > 0 ? (
						<>
							<div
								className="pointer-events-none absolute bottom-0 top-0 border-r-2 border-dashed border-line/90"
								style={{
									left: mmToPx(p.foldBackMm ?? 0),
								}}
								aria-hidden
							/>
							<div
								className="pointer-events-none absolute bottom-0 top-0 border-l-2 border-dashed border-line/90"
								style={{
									right: mmToPx(p.foldBackMm ?? 0),
								}}
								aria-hidden
							/>
						</>
					) : null}
					{hasFoldLine(p.foldMethod) ? (
						<div
							data-guide-handle={guidesEditable ? "fold" : undefined}
							role={guidesEditable ? "slider" : undefined}
							aria-label={`折线 ${Math.round(p.foldLineRatio * h * 10) / 10} mm`}
							title={`折线 ${Math.round(p.foldLineRatio * h * 10) / 10} mm`}
							onPointerDown={(e) => startGuideDrag(e, "fold")}
							className={`absolute inset-x-0 -mt-2 h-4 border-t-2 border-dashed border-line ${guidesEditable ? "cursor-row-resize" : "pointer-events-none"}`}
							style={{ top: `${p.foldLineRatio * 100}%` }}
						/>
					) : null}
					<div
						data-guide-handle={guidesEditable ? "sew" : undefined}
						role={guidesEditable ? "slider" : undefined}
						aria-label={`车缝边 上缘偏移 ${Math.round(p.sewGuideOffsetMm * 10) / 10} mm`}
						title={`车缝边上缘偏移 ${Math.round(p.sewGuideOffsetMm * 10) / 10} mm`}
						onPointerDown={(e) => startGuideDrag(e, "sew")}
						className={`absolute inset-x-1 -mt-2 h-4 border-t-2 border-brick/80 ${guidesEditable ? "cursor-row-resize" : "pointer-events-none"}`}
						style={{ top: mmToPx(p.sewGuideOffsetMm) }}
					/>
				</>
			) : null}
			{frameEditable ? (
				<>
					{/* Edge midpoints — single axis; corners own diagonal hit targets */}
					<div
						data-resize-handle="n"
						role="separator"
						aria-label="上边调整高度"
						title="拖拽改高度"
						className={`${handleClass} left-1/2 top-0 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize rounded-sm`}
						onPointerDown={(e) => startResize(e, "n")}
					/>
					<div
						data-resize-handle="s"
						role="separator"
						aria-label="下边调整高度"
						title="拖拽改高度"
						className={`${handleClass} bottom-0 left-1/2 h-3.5 w-3.5 -translate-x-1/2 translate-y-1/2 cursor-ns-resize rounded-sm`}
						onPointerDown={(e) => startResize(e, "s")}
					/>
					<div
						data-resize-handle="e"
						role="separator"
						aria-label="右边调整宽度"
						title="拖拽改宽度"
						className={`${handleClass} top-1/2 right-0 h-3.5 w-3.5 translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded-sm`}
						onPointerDown={(e) => startResize(e, "e")}
					/>
					<div
						data-resize-handle="w"
						role="separator"
						aria-label="左边调整宽度"
						title="拖拽改宽度"
						className={`${handleClass} top-1/2 left-0 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded-sm`}
						onPointerDown={(e) => startResize(e, "w")}
					/>
					{/* Corners — dual-axis width + height */}
					<div
						data-resize-handle="nw"
						role="separator"
						aria-label="左上角调整宽高"
						title="拖拽同时改宽高"
						className={`${handleClass} left-0 top-0 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize rounded-sm`}
						onPointerDown={(e) => startResize(e, "nw")}
					/>
					<div
						data-resize-handle="ne"
						role="separator"
						aria-label="右上角调整宽高"
						title="拖拽同时改宽高"
						className={`${handleClass} top-0 right-0 h-3.5 w-3.5 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize rounded-sm`}
						onPointerDown={(e) => startResize(e, "ne")}
					/>
					<div
						data-resize-handle="sw"
						role="separator"
						aria-label="左下角调整宽高"
						title="拖拽同时改宽高"
						className={`${handleClass} bottom-0 left-0 h-3.5 w-3.5 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize rounded-sm`}
						onPointerDown={(e) => startResize(e, "sw")}
					/>
					<div
						data-resize-handle="se"
						role="separator"
						aria-label="右下角调整宽高"
						title="拖拽同时改宽高"
						className={`${handleClass} right-0 bottom-0 h-3.5 w-3.5 translate-x-1/2 translate-y-1/2 cursor-nwse-resize rounded-sm`}
						onPointerDown={(e) => startResize(e, "se")}
					/>
				</>
			) : null}
			<div
				className="absolute overflow-hidden"
				style={{
					left: mmToPx(editableRegion.left),
					top: mmToPx(editableRegion.top),
					width: mmToPx(editableRegion.width),
					height: mmToPx(editableRegion.height),
				}}
			>
				<LabelContentPreview
					item={item}
					productSpec={productSpec}
					widthMm={editableRegion.width}
					heightMm={editableRegion.height}
					editable={allowContentEdit}
					contentPolicy={
						liteMode ? canvasContentPolicy(item.materialType) : undefined
					}
					logoImageUrl={previewImages.logoUrl}
					darkSurface={darkLabel}
					selectedTextField={selectedTextField}
					onSelectTextField={setSelectedTextField}
					onContentChange={onContentChange}
				/>
			</div>
		</div>
		</div>
	);
}

const CARE_OPTIONS = Object.keys(CARE_SYMBOL_LABELS);

function missingRing(missing: boolean): string {
	return missing
		? "rounded-sm outline outline-1 outline-dashed outline-brick/80 bg-brick/5"
		: "";
}

function LabelContentPreview({
	item,
	productSpec,
	widthMm: _widthMm,
	editable,
	contentPolicy,
	logoImageUrl,
	darkSurface = false,
	selectedTextField,
	onSelectTextField,
	onContentChange,
}: {
	item: DesignItemRecord;
	productSpec: ProductTypeSpec;
	widthMm: number;
	heightMm: number;
	editable: boolean;
	contentPolicy?: ReturnType<typeof canvasContentPolicy>;
	logoImageUrl?: string;
	darkSurface?: boolean;
	selectedTextField: TextStyleField | null;
	onSelectTextField: (field: TextStyleField | null) => void;
	onContentChange: (patch: Partial<ItemContent>) => void;
}) {
	const c = item.content;
	const mt = item.materialType;
	const missing = missingCustomerFieldCodes(
		item.params,
		c,
		productSpec,
	);
	const displayLogoText = effectiveContentText(c, "logoText");
	const displayBrand = effectiveContentText(c, "brandName");
	const displayComposition = effectiveContentText(c, "composition");
	const displaySize = effectiveContentText(c, "sizeLabel");
	const careSymbols = effectiveCareSymbols(c);
	const care = careSymbols
		.map((s) => CARE_SYMBOL_LABELS[s] ?? s)
		.join(" ");
	const muted = darkSurface ? "text-paper/70" : "text-brown/60";
	const secondary = darkSurface ? "text-paper/85" : "text-brown";
	const primary = darkSurface ? "text-paper" : "text-ink";
	const presetHint = (usingPreset: boolean) => (usingPreset ? muted : "");

	function fieldCss(field: TextStyleField): CSSProperties {
		const resolved = resolveTextStyle(
			c.textStyles,
			c.companyPresetContent?.textStyles,
			field,
		);
		const css = textStyleToCss(resolved, CANVAS_PX_PER_MM);
		const hasOwnColor =
			Boolean(c.textStyles?.[field]?.color) ||
			Boolean(c.companyPresetContent?.textStyles?.[field]?.color);
		if (darkSurface && !hasOwnColor) {
			css.color = "#f5f2eb";
		}
		return css;
	}

	function inlineField(
		field: TextStyleField,
		displayValue: string,
		storedValue: string,
		onSave: (v: string) => void,
		className: string,
		multiline = false,
		isMissing = false,
		usingPreset = false,
		placeholder?: string,
	) {
		const value = editable ? storedValue : displayValue;
		const selected = selectedTextField === field;
		const style = fieldCss(field);
		const selectedRing = selected
			? "ring-1 ring-brick/70 bg-brick/5"
			: "";
		if (!editable) {
			return (
				<span
					className={`${className} ${presetHint(usingPreset)} ${missingRing(isMissing)} ${selectedRing}`}
					style={style}
				>
					{displayValue || placeholder}
				</span>
			);
		}
		const Tag = multiline ? "textarea" : "input";
		return (
			<Tag
				className={`${className} ${missingRing(isMissing)} ${selectedRing} w-full border-0 bg-transparent p-0 text-center outline-none focus:ring-1 focus:ring-brick/50 ${presetHint(usingPreset && !storedValue.trim())}`}
				style={style}
				value={value}
				placeholder={placeholder ?? displayValue}
				rows={multiline ? 2 : undefined}
				onClick={(e) => {
					e.stopPropagation();
					onSelectTextField(field);
				}}
				onFocus={() => onSelectTextField(field)}
				onPointerDown={(e) => e.stopPropagation()}
				onChange={(e) => onSave(e.target.value)}
			/>
		);
	}

	const careLayout = mt === "single_end_care_label";

	return (
		<span
			className={`relative flex h-full w-full flex-col overflow-hidden px-0.5 py-0.5 text-center leading-tight ${primary} ${editable ? "" : "pointer-events-none"} ${
				careLayout
					? "grid grid-rows-[minmax(0,1.1fr)_minmax(0,1.6fr)_minmax(0,1fr)] gap-0.5"
					: "justify-center gap-0.5"
			}`}
		>
			{careLayout ? (
				<>
					<div
						className="pointer-events-none absolute inset-x-1 border-t border-dashed border-brown/35"
						style={{ top: "30%" }}
						aria-hidden
					/>
					<div
						className="pointer-events-none absolute inset-x-1 border-t border-dashed border-brown/35"
						style={{ top: "62%" }}
						aria-hidden
					/>
					<span
						className={`pointer-events-none absolute left-0.5 top-0 text-[7px] tracking-wide ${muted}`}
						aria-hidden
					>
						品牌区
					</span>
					<span
						className={`pointer-events-none absolute left-0.5 text-[7px] tracking-wide ${muted}`}
						style={{ top: "31%" }}
						aria-hidden
					>
						成分区
					</span>
					<span
						className={`pointer-events-none absolute bottom-0.5 left-0.5 text-[7px] tracking-wide ${muted}`}
						aria-hidden
					>
						护理/尺码
					</span>
				</>
			) : null}
			<div
				className={
					careLayout
						? "flex min-h-0 flex-col items-center justify-center gap-0.5"
						: "contents"
				}
			>
			{contentPolicy?.logoImage !== false &&
				(logoImageUrl ? (
					<img
						src={logoImageUrl}
						alt=""
						className="mx-auto max-h-[45%] max-w-[90%] object-contain"
						draggable={false}
					/>
				) : missing.has("logo_image") ? (
					<span
						className={`mx-auto block max-w-[90%] py-1 text-[8px] text-brick ${missingRing(true)}`}
					>
						须上传 Logo
					</span>
				) : null)}
			{contentPolicy?.logoText !== false
				? inlineField(
						"logoText",
						displayLogoText,
						c.logoText,
						(v) => onContentChange({ logoText: v }),
						"truncate tracking-wide",
						false,
						false,
						!c.logoText.trim(),
						"Logo 文字",
					)
				: null}
			{contentPolicy?.brandName !== false && mt !== "single_end_size_label"
				? inlineField(
						"brandName",
						displayBrand,
						c.brandName,
						(v) => onContentChange({ brandName: v }),
						"truncate",
						false,
						missing.has("brand_name") || missing.has("brand_logo_text"),
						!c.brandName.trim(),
						"品牌名",
					)
				: null}
			</div>
			{mt === "single_end_care_label" && contentPolicy?.composition !== false ? (
				<div className="flex min-h-0 flex-col justify-center px-0.5">
					{inlineField(
						"composition",
						displayComposition,
						c.composition,
						(v) => onContentChange({ composition: v }),
						"line-clamp-4 break-words text-[9px] leading-snug",
						true,
						missing.has("composition"),
						!c.composition.trim(),
						"成分文案",
					)}
				</div>
			) : null}
			{mt === "single_end_size_label" && contentPolicy?.sizeLabel !== false
				? inlineField(
						"sizeLabel",
						displaySize,
						c.sizeLabel,
						(v) => onContentChange({ sizeLabel: v }),
						"truncate",
						false,
						missing.has("single_end_size_label"),
						!c.sizeLabel.trim(),
						"尺码",
					)
				: null}
			{mt === "single_end_care_label" &&
			(contentPolicy?.careSymbols !== false ||
				contentPolicy?.sizeLabel !== false) ? (
				<div className="flex min-h-0 flex-col items-center justify-end gap-0.5 pb-0.5">
					{!editable && care ? (
						<span
							className={`truncate ${secondary} ${missingRing(missing.has("care_symbols"))}`}
						>
							{care}
						</span>
					) : null}
					{editable && contentPolicy?.careSymbols !== false ? (
						<div
							className={`flex flex-wrap justify-center gap-0.5 ${missingRing(missing.has("care_symbols"))}`}
							onClick={(e) => e.stopPropagation()}
						>
							{CARE_OPTIONS.map((key) => {
								const on = c.careSymbols.includes(key);
								return (
									<button
										key={key}
										type="button"
										className={`rounded border px-0.5 text-[8px] ${on ? "border-brick bg-brick/15 text-ink" : darkSurface ? "border-paper/40 text-paper/80" : "border-line text-brown/70"}`}
										onClick={() => {
											const next = on
												? c.careSymbols.filter((s) => s !== key)
												: [...c.careSymbols, key];
											onContentChange({ careSymbols: next });
										}}
									>
										{CARE_SYMBOL_LABELS[key]}
									</button>
								);
							})}
						</div>
					) : null}
					{contentPolicy?.sizeLabel !== false
						? inlineField(
								"sizeLabel",
								displaySize,
								c.sizeLabel,
								(v) => onContentChange({ sizeLabel: v }),
								"truncate text-[9px]",
								false,
								missing.has("single_end_size_label"),
								!c.sizeLabel.trim(),
							)
						: null}
				</div>
			) : null}
		</span>
	);
}