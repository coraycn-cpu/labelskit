import { useCallback, useRef, useState } from "react";
import type { DesignItemParams, DesignItemRecord } from "../../../shared/design";
import {
	CANVAS_PX_PER_MM,
	CANVAS_RULER_PX,
	type CanvasViewMode,
} from "../../../shared/canvas-ui";
import { CARE_SYMBOL_LABELS } from "../../../shared/item-content";
import { recalcExpandedDimensions, withParamDefaults } from "../../../shared/item-params";
import { defaultSchemaFor } from "../../../shared/parameter-schemas";
import type { ProductTypeSpec } from "../../../shared/product-types";
import { getProductTypeSpec } from "../../../shared/product-types";
import { suiteLayoutOffsetMm } from "../../lib/canvas-ui-storage";

interface ViewportProps {
	items: DesignItemRecord[];
	viewMode: CanvasViewMode;
	selectedItemId: string | null;
	showGrid: boolean;
	zoom: number;
	panX: number;
	panY: number;
	editableGuides: boolean;
	onViewportChange: (next: {
		zoom?: number;
		panX?: number;
		panY?: number;
	}) => void;
	onSelectItem: (itemId: string) => void;
	onItemParamsChange: (
		itemId: string,
		patch: Partial<DesignItemParams>,
	) => void;
	resolveProductTypeSpec?: (materialType: DesignItemRecord["materialType"]) => ProductTypeSpec;
}

function mmToPx(mm: number): number {
	return mm * CANVAS_PX_PER_MM;
}

function hasFoldLine(foldMethod: string): boolean {
	return /中折|对折/.test(foldMethod);
}

export function MmCanvasViewport({
	items,
	viewMode,
	selectedItemId,
	showGrid,
	zoom,
	panX,
	panY,
	editableGuides,
	onViewportChange,
	onSelectItem,
	onItemParamsChange,
	resolveProductTypeSpec,
}: ViewportProps) {
	const specFor = (materialType: DesignItemRecord["materialType"]) =>
		resolveProductTypeSpec?.(materialType) ??
		getProductTypeSpec(materialType);
	const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(
		null,
	);
	const [isPanning, setIsPanning] = useState(false);

	const onWheel = useCallback(
		(e: React.WheelEvent) => {
			e.preventDefault();
			const delta = e.deltaY > 0 ? -0.08 : 0.08;
			const nextZoom = Math.min(3, Math.max(0.35, zoom + delta * zoom));
			onViewportChange({ zoom: nextZoom });
		},
		[zoom, onViewportChange],
	);

	const onPointerDown = (e: React.PointerEvent) => {
		if (e.button !== 0 && e.button !== 1) return;
		const target = e.target as HTMLElement;
		if (target.closest("[data-canvas-item]")) return;
		if (target.closest("[data-guide-handle]")) return;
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

	const worldW = 220;
	const worldH = 160;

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
				backgroundPosition: `${panX}px ${panY}px`,
			}
		: undefined;

	return (
		<div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-paper">
			<div className="flex min-h-0 flex-1">
				<div
					className="shrink-0 border-r border-line bg-linen/90"
					style={{ width: CANVAS_RULER_PX }}
					aria-hidden
				>
					<VerticalRuler zoom={zoom} panY={panY} heightMm={worldH} />
				</div>
				<div className="flex min-h-0 min-w-0 flex-1 flex-col">
					<HorizontalRuler zoom={zoom} panX={panX} widthMm={worldW} />
					<div
						role="application"
						aria-label="毫米画板"
						className={`relative min-h-[420px] flex-1 touch-none overflow-hidden bg-paper ${isPanning ? "cursor-grabbing" : "cursor-grab"}`}
						style={gridStyle}
						onWheel={onWheel}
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
								const pos =
									viewMode === "suite"
										? suiteLayoutOffsetMm(index)
										: { x: 70, y: 50 };
								const selected = item.id === selectedItemId;
								const showGuides =
									viewMode === "item" || selected;
								const guidesEditable =
									editableGuides && selected && showGuides;
								return (
									<div
										key={item.id}
										className="absolute"
										style={{
											left: mmToPx(pos.x),
											top: mmToPx(pos.y),
										}}
									>
										{guidesEditable ? (
											<CanvasItemToolbar
												item={item}
												productSpec={specFor(item.materialType)}
												onParamsChange={(patch) =>
													onItemParamsChange(item.id, patch)
												}
											/>
										) : null}
										<CanvasLabelItem
											item={item}
											xMm={0}
											yMm={guidesEditable ? 0 : 0}
											offsetToolbar={guidesEditable}
											productSpec={specFor(item.materialType)}
											selected={selected}
											showGuides={showGuides}
											guidesEditable={guidesEditable}
											dimmed={
												viewMode === "item" &&
												!selected &&
												items.length > 1
											}
											onSelect={() => onSelectItem(item.id)}
											onParamsChange={(patch) =>
												onItemParamsChange(item.id, patch)
											}
										/>
									</div>
								);
							})}
						</div>
					</div>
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
			className="relative h-7 shrink-0 overflow-hidden border-b border-line bg-linen/90 text-[10px] text-brown"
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
							height: mm % 25 === 0 ? 12 : 6,
						}}
					>
						{mm % 25 === 0 ? (
							<span className="absolute -top-0.5 left-0.5 whitespace-nowrap">
								{mm} mm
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
		<div className="relative h-full w-full overflow-hidden pt-7" aria-hidden>
			<div
				className="absolute left-0 top-7 w-full"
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
							width: mm % 25 === 0 ? 12 : 6,
						}}
					>
						{mm % 25 === 0 ? (
							<span
								className="absolute left-3 whitespace-nowrap"
								style={{
									top: -4,
									writingMode: "vertical-rl",
								}}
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
}: {
	item: DesignItemRecord;
	productSpec: ProductTypeSpec;
	onParamsChange: (patch: Partial<DesignItemParams>) => void;
}) {
	const p = withParamDefaults(item.params);
	const spec = productSpec;
	const schema = defaultSchemaFor(item.materialType);
	const foldOptions =
		schema.fields.find((f) => f.key === "foldMethod")?.options ?? [];
	const sewOptions =
		schema.fields.find((f) => f.key === "sewPlacement")?.options ?? [];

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

	return (
		<div
			className="absolute bottom-full left-0 z-20 mb-1 flex max-w-[min(280px,90vw)] flex-col gap-1 rounded-[var(--radius-sm)] border border-line bg-paper p-2 text-[10px] text-brown shadow-sm"
			onClick={(e) => e.stopPropagation()}
			onPointerDown={(e) => e.stopPropagation()}
		>
			<label className="flex flex-col gap-0.5">
				<span>材质（画布）</span>
				<select
					className="border border-line bg-linen px-1 py-0.5 text-ink"
					value={p.material}
					onChange={(e) => onParamsChange({ material: e.target.value })}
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
						value={p.sewPlacement}
						onChange={(e) =>
							onParamsChange({ sewPlacement: e.target.value })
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
						max={12}
						step={0.5}
						className="border border-line bg-linen px-1 py-0.5 text-ink"
						value={p.seamAllowanceMm}
						onChange={(e) =>
							onParamsChange({
								seamAllowanceMm: Math.max(
									0,
									Number(e.target.value) || 0,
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
		</div>
	);
}

function CanvasLabelItem({
	item,
	xMm,
	yMm,
	offsetToolbar,
	productSpec,
	selected,
	showGuides,
	guidesEditable,
	dimmed,
	onSelect,
	onParamsChange,
}: {
	item: DesignItemRecord;
	xMm: number;
	yMm: number;
	offsetToolbar?: boolean;
	productSpec: ProductTypeSpec;
	selected: boolean;
	showGuides: boolean;
	guidesEditable: boolean;
	dimmed: boolean;
	onSelect: () => void;
	onParamsChange: (patch: Partial<DesignItemParams>) => void;
}) {
	const p = withParamDefaults(item.params);
	const bounds = productSpec.dimensionBounds;
	const w = p.finishedWidthMm;
	const h = p.finishedHeightMm;
	const inset = p.safetyInsetMm;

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

		const onMove = (ev: PointerEvent) => {
			const localY = (ev.clientY - rect.top) / CANVAS_PX_PER_MM;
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
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
		};

		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
	};

	const startResize = (
		e: React.PointerEvent,
		edge: "right" | "bottom" | "corner",
	) => {
		if (!guidesEditable) return;
		e.stopPropagation();
		e.preventDefault();
		const startX = e.clientX;
		const startY = e.clientY;
		const startW = w;
		const startH = h;

		const onMove = (ev: PointerEvent) => {
			const dx = (ev.clientX - startX) / CANVAS_PX_PER_MM;
			const dy = (ev.clientY - startY) / CANVAS_PX_PER_MM;
			let nextW = startW;
			let nextH = startH;
			if (edge === "right" || edge === "corner") {
				nextW = Math.min(
					bounds.finishedWidthMm.max,
					Math.max(bounds.finishedWidthMm.min, startW + dx),
				);
			}
			if (edge === "bottom" || edge === "corner") {
				nextH = Math.min(
					bounds.finishedHeightMm.max,
					Math.max(bounds.finishedHeightMm.min, startH + dy),
				);
			}
			const expanded = recalcExpandedDimensions({
				...p,
				finishedWidthMm: Math.round(nextW * 10) / 10,
				finishedHeightMm: Math.round(nextH * 10) / 10,
			});
			onParamsChange({
				finishedWidthMm: Math.round(nextW * 10) / 10,
				finishedHeightMm: Math.round(nextH * 10) / 10,
				expandedWidthMm: expanded.expandedWidthMm,
				expandedHeightMm: expanded.expandedHeightMm,
			});
		};

		const onUp = () => {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
		};

		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
	};

	return (
		<button
			type="button"
			data-canvas-item
			onClick={(e) => {
				e.stopPropagation();
				onSelect();
			}}
			className={`relative block border-2 bg-paper p-0 text-left transition-[width,height] duration-150 ${selected ? "border-brick ring-2 ring-brick/30" : "border-ink/80 hover:border-brick"} ${dimmed ? "pointer-events-none opacity-25" : ""}`}
			style={{
				left: mmToPx(xMm),
				top: mmToPx(offsetToolbar ? 0 : yMm),
				width: mmToPx(w),
				height: mmToPx(h),
			}}
		>
			{showGuides ? (
				<>
					<div
						className="pointer-events-none absolute border border-dashed border-ochre/90"
						style={{
							left: mmToPx(inset),
							top: mmToPx(inset),
							width: mmToPx(Math.max(0, w - inset * 2)),
							height: mmToPx(Math.max(0, h - inset * 2)),
						}}
						aria-hidden
					/>
					{hasFoldLine(p.foldMethod) ? (
						<div
							data-guide-handle={guidesEditable ? "fold" : undefined}
							role={guidesEditable ? "slider" : undefined}
							aria-label="折线"
							onPointerDown={(e) => startGuideDrag(e, "fold")}
							className={`absolute inset-x-0 border-t-2 border-dashed border-line ${guidesEditable ? "cursor-row-resize" : "pointer-events-none"}`}
							style={{ top: `${p.foldLineRatio * 100}%` }}
						/>
					) : null}
					<div
						data-guide-handle={guidesEditable ? "sew" : undefined}
						role={guidesEditable ? "slider" : undefined}
						aria-label="车缝边"
						onPointerDown={(e) => startGuideDrag(e, "sew")}
						className={`absolute inset-x-1 border-t-2 border-brick/80 ${guidesEditable ? "cursor-row-resize" : "pointer-events-none"}`}
						style={{ top: mmToPx(p.sewGuideOffsetMm) }}
					/>
				</>
			) : null}
			{guidesEditable ? (
				<>
					<div
						role="separator"
						aria-label="调整宽度"
						className="absolute top-0 -right-1 h-full w-2 cursor-ew-resize"
						onPointerDown={(e) => startResize(e, "right")}
					/>
					<div
						role="separator"
						aria-label="调整高度"
						className="absolute -bottom-1 left-0 h-2 w-full cursor-ns-resize"
						onPointerDown={(e) => startResize(e, "bottom")}
					/>
					<div
						role="separator"
						aria-label="调整尺寸"
						className="absolute -bottom-1 -right-1 h-3 w-3 cursor-nwse-resize rounded-sm border border-brick bg-paper"
						onPointerDown={(e) => startResize(e, "corner")}
					/>
				</>
			) : null}
			<LabelContentPreview item={item} widthMm={w} heightMm={h} />
		</button>
	);
}

function LabelContentPreview({
	item,
	widthMm,
}: {
	item: DesignItemRecord;
	widthMm: number;
	heightMm: number;
}) {
	const c = item.content;
	const mt = item.materialType;
	const care = c.careSymbols
		.map((s) => CARE_SYMBOL_LABELS[s] ?? s)
		.join(" ");
	const fontSize = widthMm < 30 ? 7 : widthMm < 40 ? 8 : 9;

	return (
		<span
			className="pointer-events-none flex h-full w-full flex-col justify-center gap-0.5 overflow-hidden px-0.5 py-0.5 text-center leading-tight text-ink"
			style={{ fontSize }}
		>
			<span className="truncate font-display tracking-wide">{c.logoText}</span>
			{mt !== "size_label" ? (
				<span className="truncate text-brown">{c.brandName}</span>
			) : null}
			{mt === "care_label" && c.composition ? (
				<span className="line-clamp-3 break-all text-brown">
					{c.composition}
				</span>
			) : null}
			{(mt === "care_label" || mt === "size_label") && c.sizeLabel ? (
				<span className="truncate text-brown">{c.sizeLabel}</span>
			) : null}
			{mt === "care_label" && care ? (
				<span className="truncate text-brown">{care}</span>
			) : null}
			{mt === "hangtag" && c.logoNote ? (
				<span className="line-clamp-2 text-brown">{c.logoNote}</span>
			) : null}
		</span>
	);
}