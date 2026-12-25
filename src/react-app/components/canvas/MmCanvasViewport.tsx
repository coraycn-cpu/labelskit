import {
	useEffect,
	useRef,
	useState,
	type CSSProperties,
	type PointerEvent,
} from "react";
import type { DesignItemParams, DesignItemRecord } from "../../../shared/design";
import {
	CANVAS_MAX_ZOOM,
	CANVAS_PX_PER_MM,
	CANVAS_RULER_PX,
	type CanvasItemPosition,
	type CanvasViewMode,
	type PreviewRenderMode,
} from "../../../shared/canvas-ui";
import { SpecAnnotationOverlay } from "./SpecAnnotationOverlay";
import type { ItemContent } from "../../../shared/item-content";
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
	resolveMaterialTextureUrl,
	type MaterialRecord,
} from "../../../shared/materials";
import { resolveCanvasPreviewImages } from "../../../shared/param-images";
import type { ProductTypeSpec } from "../../../shared/product-types";
import { getProductTypeSpec } from "../../../shared/product-types";
import {
	DEFAULT_TEXT_STYLE,
	TEXT_COLOR_SWATCHES,
	resolveTextStyle,
	type TextStyle,
	type TextStyleField,
} from "../../../shared/text-styles";
import {
	buildRemoveCanvasElementPatch,
	canvasElementIsDeletable,
	clampElementRect,
	freeTextSlotFontSizeMm,
	isPresetIconElementKey,
	isTextSlotElementKey,
	presetIconSlotIdFromElementKey,
	resolveCanvasElements,
	textSlotIdFromElementKey,
	type CanvasElementKey,
} from "../../../shared/canvas-element-layout";
import { canvasContentPolicy } from "../../../shared/customer-canvas-policy";
import {
	missingCustomerFieldCodes,
	primaryLogoImageParamKey,
} from "../../../shared/item-definition";
import { deriveEditableRegionMm, hasPrintableEditableRegion } from "../../../shared/canvas-editable-region";
import { GUIDE_COLORS } from "../../../shared/guide-legend";
import {
	computeSewGuideGeometryMm,
	resolveFixMethodForItem,
} from "../../../shared/sew-guide-geometry";
import {
	LABEL_KIND_LABELS,
	sewGuideEdgeForFix,
} from "../../../shared/woven-taxonomy";
import { suiteRoleFor } from "../../../shared/suite-roles";
import { suiteLayoutOffsetMm } from "../../lib/canvas-ui-storage";
import { SewGuideOverlaySvg } from "../SewGuideOverlaySvg";
import { TextStyleControls } from "./TextStyleControls";
import { EditableRegionContent } from "./EditableRegionContent";

interface ViewportProps {
	items: DesignItemRecord[];
	viewMode: CanvasViewMode;
	selectedItemId: string | null;
	showGrid: boolean;
	showDimensions: boolean;
	/** 实缝效果下是否叠加车缝位辅助区 */
	showSewGuides?: boolean;
	zoom: number;
	panX: number;
	panY: number;
	/** CAD：可拖折线/车缝引导线（轻量编辑保持 false） */
	editableGuides: boolean;
	/** 轻量编辑：拖移整枚物料和编辑安全区内容，尺寸和折缝只读 */
	liteMode?: boolean;
	/** 手掌工具：主指针平移，可用于触屏。 */
	panMode?: boolean;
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
	selectedCanvasElement?: CanvasElementKey | null;
	onSelectCanvasElement?: (key: CanvasElementKey | null) => void;
	resolveProductTypeSpec?: (materialType: DesignItemRecord["materialType"]) => ProductTypeSpec;
	materials?: readonly MaterialRecord[];
	canUndo?: boolean;
	canRedo?: boolean;
	onUndo?: () => void;
	onRedo?: () => void;
}

type ResizeEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
type SurfacePointer = PointerEvent<HTMLDivElement>;
type StartSurfaceDrag = (
	e: SurfacePointer,
	move: (e: SurfacePointer) => void,
) => boolean;

const CONTROL_SELECTOR =
	"input, textarea, select, button, label, a[href], [contenteditable]:not([contenteditable=false]), [data-canvas-chrome]";
const TEXT_CONTROL_SELECTOR =
	"input, textarea, select, [contenteditable]:not([contenteditable=false])";
const BLANK_EXCLUSION_SELECTOR =
	`${CONTROL_SELECTOR}, [data-canvas-item]:not([data-canvas-active]), [data-canvas-element], [data-item-move-handle], [data-guide-handle], [data-resize-handle]`;
const DRAG_THRESHOLD_PX = 3;
const CANVAS_TEXT_FIELDS: Partial<Record<CanvasElementKey, TextStyleField>> = {
	logoText: "logoText",
	brandName: "brandName",
	composition: "composition",
	careTextZh: "careTextZh",
	sizeLabel: "sizeLabel",
};

function isCanvasControl(target: EventTarget | null): boolean {
	return target instanceof Element && Boolean(target.closest(CONTROL_SELECTOR));
}

function isCanvasBlank(target: EventTarget): boolean {
	return target instanceof Element && !target.closest(BLANK_EXCLUSION_SELECTOR);
}

function mmToPx(mm: number): number {
	return mm * CANVAS_PX_PER_MM;
}

export function MmCanvasViewport({
	items,
	viewMode,
	selectedItemId,
	showGrid,
	showDimensions,
	showSewGuides = false,
	zoom,
	panX,
	panY,
	editableGuides,
	liteMode = true,
	panMode = false,
	previewMode = "sewn",
	itemPositions,
	onViewportChange,
	onSelectItem,
	onItemPositionChange,
	onItemParamsChange,
	onItemContentChange,
	selectedCanvasElement: controlledCanvasElement,
	onSelectCanvasElement,
	resolveProductTypeSpec,
	materials,
	canUndo = false,
	canRedo = false,
	onUndo,
	onRedo,
}: ViewportProps) {
	const specFor = (materialType: DesignItemRecord["materialType"]) =>
		resolveProductTypeSpec?.(materialType) ??
		getProductTypeSpec(materialType);
	const surfaceRef = useRef<HTMLDivElement | null>(null);
	const dragRef = useRef<{
		pointerId: number;
		move: (e: SurfacePointer) => void;
	} | null>(null);
	const blankPress = useRef<{
		pointerId: number;
		x: number;
		y: number;
	} | null>(null);
	const spaceDown = useRef(false);
	const spaceUsedForPan = useRef(false);
	const [spaceHeld, setSpaceHeld] = useState(false);
	const [isPanning, setIsPanning] = useState(false);
	const [localSelection, setLocalSelection] = useState<{
		itemId: string | null;
		key: CanvasElementKey;
	} | null>(null);
	const localCanvasElement = localSelection?.itemId === selectedItemId
		? localSelection.key
		: null;
	const selectedCanvasElement =
		controlledCanvasElement === undefined ? localCanvasElement : controlledCanvasElement;

	function selectCanvasElement(key: CanvasElementKey | null) {
		if (controlledCanvasElement === undefined) {
			setLocalSelection(key === null ? null : { itemId: selectedItemId, key });
		}
		onSelectCanvasElement?.(key);
	}

	useEffect(() => {
		const keyDown = (e: KeyboardEvent) => {
			if (e.key !== " " || e.defaultPrevented ||
				(e.target instanceof Element && e.target.closest(TEXT_CONTROL_SELECTOR))) return;
			const surface = surfaceRef.current;
			const pointerOverCanvas = surface?.matches(":hover");
			const focusInCanvas = e.target instanceof Node && surface?.contains(e.target);
			if (focusInCanvas && isCanvasControl(e.target)) return;
			if (!pointerOverCanvas && !focusInCanvas) return;
			e.preventDefault();
			if (spaceDown.current || e.repeat) return;
			spaceDown.current = true;
			spaceUsedForPan.current = false;
			setSpaceHeld(true);
		};
		const clearSpace = () => {
			spaceDown.current = false;
			spaceUsedForPan.current = false;
			setSpaceHeld(false);
		};
		const keyUp = (e: KeyboardEvent) => {
			if (e.key === " ") clearSpace();
		};
		const onBlur = () => {
			clearSpace();
			const pointerId = dragRef.current?.pointerId;
			const surface = surfaceRef.current;
			blankPress.current = null;
			dragRef.current = null;
			setIsPanning(false);
			if (pointerId != null && surface?.hasPointerCapture(pointerId)) {
				surface.releasePointerCapture(pointerId);
			}
		};
		window.addEventListener("keydown", keyDown);
		window.addEventListener("keyup", keyUp);
		window.addEventListener("blur", onBlur);
		return () => {
			window.removeEventListener("keydown", keyDown);
			window.removeEventListener("keyup", keyUp);
			window.removeEventListener("blur", onBlur);
		};
	}, []);

	useEffect(() => {
		const el = surfaceRef.current;
		if (!el) return;
		const onWheelNative = (e: WheelEvent) => {
			if (dragRef.current || !e.deltaY || isCanvasControl(e.target)) return;
			e.preventDefault();
			const delta = e.deltaY > 0 ? -0.08 : 0.08;
			const nextZoom = Math.min(
				CANVAS_MAX_ZOOM,
				Math.max(Math.min(0.1, zoom), zoom + delta * zoom),
			);
			onViewportChange({ zoom: nextZoom, panX: 0, panY: 0 });
		};
		el.addEventListener("wheel", onWheelNative, { passive: false });
		return () => el.removeEventListener("wheel", onWheelNative);
	}, [zoom, onViewportChange]);

	const startSurfaceDrag: StartSurfaceDrag = (e, move) => {
		const surface = surfaceRef.current;
		if (!surface || dragRef.current) return false;
		e.stopPropagation();
		e.preventDefault();
		surface.focus({ preventScroll: true });
		surface.setPointerCapture(e.pointerId);
		blankPress.current = null;
		dragRef.current = { pointerId: e.pointerId, move };
		return true;
	};

	const onPointerDownCapture = (e: SurfacePointer) => {
		if (isCanvasControl(e.target)) return;
		const primary = e.button === 0 && e.isPrimary;
		if (dragRef.current) {
			e.stopPropagation();
			e.preventDefault();
			return;
		}
		if (e.button === 1 || (primary && (panMode || spaceDown.current))) {
			// Capture before item/content handlers can turn this pointer into an edit.
			const { clientX, clientY } = e;
			if (startSurfaceDrag(e, (move) => {
				onViewportChange({
					panX: panX + move.clientX - clientX,
					panY: panY + move.clientY - clientY,
				});
			})) {
				if (spaceDown.current) spaceUsedForPan.current = true;
				setIsPanning(true);
			}
		} else if (primary) {
			blankPress.current = isCanvasBlank(e.target)
				? { pointerId: e.pointerId, x: e.clientX, y: e.clientY }
				: null;
		}
	};

	const onPointerMove = (e: SurfacePointer) => {
		const drag = dragRef.current;
		if (drag?.pointerId === e.pointerId) drag.move(e);
		const blank = blankPress.current;
		if (blank?.pointerId === e.pointerId &&
			Math.hypot(e.clientX - blank.x, e.clientY - blank.y) >= DRAG_THRESHOLD_PX) {
			blankPress.current = null;
		}
	};

	const endPointer = (e: SurfacePointer) => {
		if (dragRef.current?.pointerId === e.pointerId &&
			(e.type !== "lostpointercapture" || e.target === e.currentTarget)) {
			dragRef.current = null;
			setIsPanning(false);
		}
		const blank = blankPress.current;
		if (blank?.pointerId === e.pointerId) {
			blankPress.current = null;
			if (e.type === "pointerup" && isCanvasBlank(e.target) &&
				Math.hypot(e.clientX - blank.x, e.clientY - blank.y) < DRAG_THRESHOLD_PX) {
				selectCanvasElement(null);
			}
		}
	};

	const handCursor = isPanning ? "cursor-grabbing" : panMode || spaceHeld ? "cursor-grab" : "";

	const selectedItem = items.find((item) => item.id === selectedItemId) ?? null;
	const selectedEditableRegion = selectedItem
		? deriveEditableRegionMm(selectedItem.materialType, selectedItem.params)
		: null;
	const selectedCanEditText = Boolean(
		selectedItem &&
			selectedEditableRegion &&
			hasPrintableEditableRegion(
				selectedEditableRegion,
				selectedItem.params.finishedWidthMm,
				selectedItem.params.finishedHeightMm,
			) &&
			(liteMode || (!liteMode && editableGuides)),
	);
	const selectedPolicy = selectedItem
		? canvasContentPolicy(selectedItem.materialType)
		: null;
	const selectedSpec = selectedItem
		? specFor(selectedItem.materialType)
		: null;
	const selectedBaseColor = selectedItem
		? (selectedItem.content.canvasVisual?.baseColor ??
			inferBaseColorFromMaterial(selectedItem.params.material) ??
			(selectedItem.materialType === "single_end_care_label"
				? "#fafafa"
				: "#f5f2eb"))
		: "#f5f2eb";
	const selectedDarkSurface = isDarkBaseColor(selectedBaseColor);
	const selectedMissing =
		selectedItem && selectedSpec
			? missingCustomerFieldCodes(
					selectedItem.params,
					selectedItem.content,
					selectedSpec,
				)
			: null;
	const selectedHasLogoImage = Boolean(
		selectedItem &&
			selectedSpec &&
			resolveCanvasPreviewImages(selectedItem.content, selectedSpec, {
				material: selectedItem.params.material,
				baseColorHex: selectedItem.content.canvasVisual?.baseColor,
			}).logoUrl,
	);
	const selectedFreeTextSlotId =
		selectedCanEditText &&
		selectedCanvasElement &&
		isTextSlotElementKey(selectedCanvasElement)
			? textSlotIdFromElementKey(selectedCanvasElement)
			: null;
	const selectedResolvedElements =
		selectedItem && selectedEditableRegion && selectedPolicy && selectedMissing
			? resolveCanvasElements(
					selectedItem.content,
					selectedItem.materialType,
					selectedEditableRegion.width,
					selectedEditableRegion.height,
					selectedPolicy,
					selectedHasLogoImage,
					selectedMissing.has("logo_image"),
				)
			: null;
	const dockedTextField =
		selectedCanEditText && selectedCanvasElement
			? (CANVAS_TEXT_FIELDS[selectedCanvasElement] ?? null)
			: null;
	const dockedTextStyle =
		selectedItem && dockedTextField
			? resolveTextStyle(
					selectedItem.content.textStyles,
					selectedItem.content.companyPresetContent?.textStyles,
					dockedTextField,
				)
			: null;
	const dockedFreeTextStyle: Required<TextStyle> | null = (() => {
		if (!selectedItem || !selectedFreeTextSlotId || !selectedCanvasElement) {
			return null;
		}
		const rect = selectedResolvedElements?.[selectedCanvasElement];
		const slotStyle = selectedItem.content.textSlotStyles?.[selectedFreeTextSlotId];
		const slotText =
			selectedItem.content.textSlotText?.[selectedFreeTextSlotId] ?? "";
		return {
			fontFamily: slotStyle?.fontFamily ?? DEFAULT_TEXT_STYLE.fontFamily,
			fontSizeMm:
				slotStyle?.fontSizeMm ??
				(rect
					? freeTextSlotFontSizeMm(rect, slotText)
					: DEFAULT_TEXT_STYLE.fontSizeMm),
			bold: slotStyle?.bold ?? false,
			color:
				slotStyle?.color ??
				(selectedDarkSurface ? "#f5f2eb" : DEFAULT_TEXT_STYLE.color),
		};
	})();

	useEffect(() => {
		if (
			!selectedItem ||
			!selectedCanvasElement ||
			!selectedCanEditText ||
			!selectedEditableRegion ||
			!selectedPolicy ||
			!selectedMissing ||
			!selectedSpec ||
			!selectedResolvedElements
		) {
			return;
		}
		const item = selectedItem;
		const elementKey = selectedCanvasElement;
		const region = selectedEditableRegion;
		const policy = selectedPolicy;
		const missing = selectedMissing;
		const spec = selectedSpec;
		const elements = selectedResolvedElements;
		const hasLogoImage = selectedHasLogoImage;

		const onKeyDown = (e: KeyboardEvent) => {
			if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
			if (
				e.target instanceof Element &&
				e.target.closest(`${TEXT_CONTROL_SELECTOR}, header, nav, footer`)
			) {
				return;
			}
			if (e.key === "Escape") {
				e.preventDefault();
				selectCanvasElement(null);
				return;
			}
			if (
				e.key === "ArrowUp" ||
				e.key === "ArrowDown" ||
				e.key === "ArrowLeft" ||
				e.key === "ArrowRight"
			) {
				const rect = elements[elementKey];
				if (!rect) return;
				const stepMm = e.shiftKey ? 2 : 0.5;
				const dx =
					e.key === "ArrowLeft" ? -stepMm : e.key === "ArrowRight" ? stepMm : 0;
				const dy =
					e.key === "ArrowUp" ? -stepMm : e.key === "ArrowDown" ? stepMm : 0;
				const clamped = clampElementRect(
					{ ...rect, xMm: rect.xMm + dx, yMm: rect.yMm + dy },
					region.width,
					region.height,
					{ presetGlyph: isPresetIconElementKey(elementKey) },
				);
				e.preventDefault();
				onItemContentChange(item.id, {
					canvasElements: { [elementKey]: clamped },
				});
				return;
			}
			if (e.key === "Delete" || e.key === "Backspace") {
				const ctx = {
					policy,
					hasLogoImage,
					logoImageRequired: missing.has("logo_image"),
				};
				if (!canvasElementIsDeletable(elementKey, ctx)) return;
				const logoParamKey = primaryLogoImageParamKey(spec);
				const patch = buildRemoveCanvasElementPatch(
					item.content,
					elementKey,
					ctx,
					logoParamKey,
				);
				if (Object.keys(patch).length === 0) return;
				e.preventDefault();
				onItemContentChange(item.id, patch);
				selectCanvasElement(null);
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	});

	useEffect(() => {
		if (!onUndo && !onRedo) return;
		const onHistoryKeyDown = (e: KeyboardEvent) => {
			if (e.defaultPrevented || !(e.metaKey || e.ctrlKey) || e.altKey) return;
			if (
				e.target instanceof Element &&
				e.target.closest(`${TEXT_CONTROL_SELECTOR}, header, nav, footer`)
			) {
				return;
			}
			const k = e.key.toLowerCase();
			if (k === "z" && !e.shiftKey && canUndo && onUndo) {
				e.preventDefault();
				onUndo();
			} else if (((k === "z" && e.shiftKey) || k === "y") && canRedo && onRedo) {
				e.preventDefault();
				onRedo();
			}
		};
		window.addEventListener("keydown", onHistoryKeyDown);
		return () => window.removeEventListener("keydown", onHistoryKeyDown);
	}, [canUndo, canRedo, onUndo, onRedo]);

	function centerSelectedElement(axis: "x" | "y") {
		if (
			!selectedItem ||
			!selectedCanvasElement ||
			!selectedCanEditText ||
			!selectedEditableRegion ||
			!selectedResolvedElements
		) {
			return;
		}
		const rect = selectedResolvedElements[selectedCanvasElement];
		if (!rect) return;
		const nextRect = clampElementRect(
			{
				...rect,
				...(axis === "x"
					? { xMm: Math.round(((selectedEditableRegion.width - rect.widthMm) / 2) * 10) / 10 }
					: { yMm: Math.round(((selectedEditableRegion.height - rect.heightMm) / 2) * 10) / 10 }),
			},
			selectedEditableRegion.width,
			selectedEditableRegion.height,
			{ presetGlyph: isPresetIconElementKey(selectedCanvasElement) },
		);
		onItemContentChange(selectedItem.id, {
			canvasElements: {
				[selectedCanvasElement]: nextRect,
			},
		});
	}

	const canCenterSelected = Boolean(
		selectedItem &&
			selectedCanvasElement &&
			selectedCanEditText &&
			selectedEditableRegion &&
			selectedResolvedElements?.[selectedCanvasElement],
	);

	const gridStyle = showGrid
		? {
				backgroundImage: `
          linear-gradient(to right, color-mix(in srgb, var(--color-line) 32%, transparent) 1px, transparent 1px),
          linear-gradient(to bottom, color-mix(in srgb, var(--color-line) 32%, transparent) 1px, transparent 1px),
          linear-gradient(to right, color-mix(in srgb, var(--color-brown) 18%, transparent) 1px, transparent 1px),
          linear-gradient(to bottom, color-mix(in srgb, var(--color-brown) 18%, transparent) 1px, transparent 1px)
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
		<div className="flex min-h-[420px] flex-1 flex-col overflow-hidden bg-paper">
			<div
				data-canvas-chrome="text-style"
				className="flex h-[40px] shrink-0 items-center gap-2 overflow-x-auto border-b border-line bg-paper px-3"
				onClick={(e) => e.stopPropagation()}
				onPointerDown={(e) => e.stopPropagation()}
				onPointerDownCapture={(e) => e.stopPropagation()}
			>
				{onUndo || onRedo ? (
					<div className="flex shrink-0 items-center gap-1 border-r border-line pr-2 text-[11px]">
						<button
							type="button"
							title="撤销 (Ctrl+Z)"
							disabled={!canUndo}
							onClick={() => onUndo?.()}
							className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-linen px-1.5 py-0.5 text-ink hover:border-brown disabled:cursor-not-allowed disabled:opacity-40"
						>
							撤销
						</button>
						<button
							type="button"
							title="重做 (Ctrl+Shift+Z)"
							disabled={!canRedo}
							onClick={() => onRedo?.()}
							className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-linen px-1.5 py-0.5 text-ink hover:border-brown disabled:cursor-not-allowed disabled:opacity-40"
						>
							重做
						</button>
					</div>
				) : null}
				{canCenterSelected ? (
					<div className="flex shrink-0 items-center gap-1 border-r border-line pr-2 text-[11px]">
						<button
							type="button"
							title="在可印区内水平居中"
							onClick={() => centerSelectedElement("x")}
							className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-linen px-1.5 py-0.5 text-ink hover:border-brown"
						>
							水平居中
						</button>
						<button
							type="button"
							title="在可印区内垂直居中"
							onClick={() => centerSelectedElement("y")}
							className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-linen px-1.5 py-0.5 text-ink hover:border-brown"
						>
							垂直居中
						</button>
					</div>
				) : null}
				{selectedItem &&
				((dockedTextField && dockedTextStyle) ||
					(selectedFreeTextSlotId && dockedFreeTextStyle)) ? (
					<div
						data-text-style-toolbar
						className="flex min-w-max items-center"
					>
						{dockedTextField && dockedTextStyle ? (
							<TextStyleControls
								field={dockedTextField}
								style={dockedTextStyle}
								onChange={(patch: TextStyle) =>
									onItemContentChange(selectedItem.id, {
										textStyles: {
											[dockedTextField]: patch,
										},
									})
								}
								compact
								showFieldLabel
							/>
						) : selectedFreeTextSlotId && dockedFreeTextStyle ? (
							<TextStyleControls
								fieldLabel="自由文字"
								style={dockedFreeTextStyle}
								onChange={(patch: TextStyle) =>
									onItemContentChange(selectedItem.id, {
										textSlotStyles: {
											[selectedFreeTextSlotId]: patch,
										},
									})
								}
								compact
								showFieldLabel
							/>
						) : null}
					</div>
				) : selectedItem &&
				  selectedCanvasElement &&
				  isPresetIconElementKey(selectedCanvasElement) ? (
					(() => {
						const slotId = presetIconSlotIdFromElementKey(selectedCanvasElement);
						const activeColor = selectedItem.content.presetIconColors?.[slotId];
						return (
							<div
								data-preset-icon-color-toolbar
								className="flex shrink-0 items-center gap-1.5"
							>
								<span className="text-[11px] text-brown">图标颜色</span>
								{TEXT_COLOR_SWATCHES.map((s) => {
									const isActive =
										activeColor?.toLowerCase() === s.value.toLowerCase();
									return (
										<button
											key={s.value}
											type="button"
											title={`图标颜色：${s.label}`}
											aria-label={`图标颜色：${s.label}`}
											aria-pressed={isActive}
											className={`h-4 w-4 cursor-pointer rounded-sm border ${
												isActive
													? "border-brick ring-1 ring-brick"
													: "border-line hover:border-brown"
											}`}
											style={{ backgroundColor: s.value }}
											onClick={() =>
												onItemContentChange(selectedItem.id, {
													presetIconColors: { [slotId]: s.value },
												})
											}
										/>
									);
								})}
								<input
									type="color"
									aria-label="图标自定义颜色"
									className="h-4 w-6 cursor-pointer border border-line bg-transparent p-0"
									value={
										activeColor && /^#[0-9A-Fa-f]{6}$/.test(activeColor)
											? activeColor
											: "#252422"
									}
									onChange={(e) =>
										onItemContentChange(selectedItem.id, {
											presetIconColors: { [slotId]: e.target.value },
										})
									}
								/>
								{activeColor ? (
									<button
										type="button"
										onClick={() =>
											onItemContentChange(selectedItem.id, {
												presetIconColors: { [slotId]: "" },
											})
										}
										className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-paper px-1.5 py-0.5 text-[11px] text-brown hover:border-brown hover:text-ink"
									>
										跟随标面
									</button>
								) : null}
							</div>
						);
					})()
				) : (
					<span className="truncate text-[11px] text-brown/80">
						单击选元素调色/居中 · 双击改字 · 方向键微调 · Ctrl+Z 撤销
					</span>
				)}
			</div>
			<div className="relative isolate min-h-0 flex-1 overflow-hidden bg-paper">
				{/* Rulers live inside the content column (above canvas, clear of side rails). */}
				<div
					className="pointer-events-none absolute left-0 top-0 z-20 flex items-center justify-center border-b border-r border-line bg-linen text-[9px] text-brown/65"
					style={{ width: CANVAS_RULER_PX, height: CANVAS_RULER_PX }}
					aria-hidden
				>
					mm
				</div>
				<div
					className="pointer-events-none absolute right-0 top-0 z-20 border-b border-line bg-linen/95"
					style={{ left: CANVAS_RULER_PX, height: CANVAS_RULER_PX }}
					aria-hidden
				>
					<HorizontalRuler zoom={zoom} panX={panX} />
				</div>
				<div
					className="pointer-events-none absolute bottom-0 left-0 z-20 border-r border-line bg-linen/95"
					style={{ top: CANVAS_RULER_PX, width: CANVAS_RULER_PX }}
					aria-hidden
				>
					<VerticalRuler zoom={zoom} panY={panY} />
				</div>
				<div
					ref={surfaceRef}
					tabIndex={-1}
					role="application"
					aria-label="毫米画板"
					className={`absolute touch-none overflow-hidden bg-paper ${handCursor} ${handCursor ? "[&_[data-canvas-item]]:[cursor:inherit] [&_[data-canvas-element]]:[cursor:inherit] [&_[data-item-move-handle]]:[cursor:inherit]" : ""}`}
					style={{
						top: CANVAS_RULER_PX,
						left: CANVAS_RULER_PX,
						right: 0,
						bottom: 0,
						...gridStyle,
					}}
					onPointerDownCapture={onPointerDownCapture}
					onPointerMove={onPointerMove}
					onPointerUp={endPointer}
					onPointerCancel={endPointer}
					onLostPointerCapture={endPointer}
					onPointerLeave={(e) => {
						if (blankPress.current?.pointerId === e.pointerId) blankPress.current = null;
					}}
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
							const showGuides = true;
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
										materials={materials}
										selected={selected}
										multiItem={items.length > 1}
										showGuides={showGuides}
										guidesEditable={cadEditable}
										frameEditable={frameEditable}
										liteMode={liteMode}
										previewMode={previewMode}
										showDimensions={showDimensions}
										showSewGuides={showSewGuides}
										dimmed={dimmed}
										onSelect={() => {
											setLocalSelection(null);
											onSelectItem(item.id);
										}}
										startSurfaceDrag={startSurfaceDrag}
										canActivateWithSpace={() => !spaceUsedForPan.current && !panMode}
										onMove={(next) =>
											onItemPositionChange(item.id, next)
										}
										onParamsChange={(patch) =>
											onItemParamsChange(item.id, patch)
										}
										onContentChange={(patch) =>
											onItemContentChange(item.id, patch)
										}
										selectedCanvasElement={
											selected
												? selectedCanvasElement
												: null
										}
										onSelectCanvasElement={
											selected
												? selectCanvasElement
												: undefined
										}
									/>
								</div>
							);
						})}
					</div>
				</div>
			</div>
		</div>
	);
}

function HorizontalRuler({
	zoom,
	panX,
}: {
	zoom: number;
	panX: number;
}) {
	const step = zoom >= 2.2 ? 1 : zoom >= 0.6 ? 5 : 10;
	const major = zoom >= 1.2 ? 10 : zoom >= 0.45 ? 25 : 50;
	const pxPerMm = CANVAS_PX_PER_MM * Math.max(zoom, 0.01);
	const startMm = Math.max(-200, Math.floor((-40 - panX) / pxPerMm / step) * step);
	const endMm = Math.min(1200, Math.ceil((2400 - panX) / pxPerMm / step) * step);
	const ticks: { mm: number; px: number }[] = [];
	for (let mm = startMm; mm <= endMm; mm += step) {
		const px = panX + mmToPx(mm) * zoom;
		if (px < -40 || px > 2400) continue;
		ticks.push({ mm, px });
	}
	return (
		<div
			className="relative h-full w-full overflow-hidden text-[10px] tabular-nums text-brown/65"
			aria-hidden
		>
			{ticks.map(({ mm, px }) => (
				<div
					key={mm}
					className="absolute bottom-0 border-l border-line/55"
					style={{
						left: px,
						height: mm % major === 0 ? 14 : 7,
					}}
				>
					{mm % major === 0 ? (
						<span className="absolute bottom-3.5 left-0.5 whitespace-nowrap leading-none">
							{mm}
						</span>
					) : null}
				</div>
			))}
		</div>
	);
}

function VerticalRuler({
	zoom,
	panY,
}: {
	zoom: number;
	panY: number;
}) {
	const step = zoom >= 2.2 ? 1 : zoom >= 0.6 ? 5 : 10;
	const major = zoom >= 1.2 ? 10 : zoom >= 0.45 ? 25 : 50;
	const pxPerMm = CANVAS_PX_PER_MM * Math.max(zoom, 0.01);
	const startMm = Math.max(-200, Math.floor((-40 - panY) / pxPerMm / step) * step);
	const endMm = Math.min(1200, Math.ceil((2400 - panY) / pxPerMm / step) * step);
	const ticks: { mm: number; px: number }[] = [];
	for (let mm = startMm; mm <= endMm; mm += step) {
		const px = panY + mmToPx(mm) * zoom;
		if (px < -40 || px > 2400) continue;
		ticks.push({ mm, px });
	}
	return (
		<div
			className="relative h-full w-full overflow-hidden text-[10px] tabular-nums text-brown/65"
			aria-hidden
		>
			{ticks.map(({ mm, px }) => (
				<div
					key={mm}
					className="absolute right-0 border-t border-line/55"
					style={{
						top: px,
						width: mm % major === 0 ? 14 : 7,
					}}
				>
					{mm % major === 0 ? (
						<span
							className={`absolute right-4 whitespace-nowrap leading-none ${px < 8 ? "top-0.5" : "-top-1.5"}`}
						>
							{mm}
						</span>
					) : null}
				</div>
			))}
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
	materials,
	selected,
	multiItem,
	showGuides,
	guidesEditable,
	frameEditable,
	liteMode,
	previewMode,
	showDimensions,
	showSewGuides,
	dimmed,
	onSelect,
	startSurfaceDrag,
	canActivateWithSpace,
	onMove,
	onParamsChange,
	onContentChange,
	selectedCanvasElement,
	onSelectCanvasElement,
}: {
	item: DesignItemRecord;
	zoom: number;
	originMm: CanvasItemPosition;
	productSpec: ProductTypeSpec;
	materials?: readonly MaterialRecord[];
	selected: boolean;
	multiItem: boolean;
	showGuides: boolean;
	guidesEditable: boolean;
	frameEditable: boolean;
	liteMode: boolean;
	previewMode: PreviewRenderMode;
	showDimensions: boolean;
	showSewGuides: boolean;
	dimmed: boolean;
	onSelect: () => void;
	startSurfaceDrag: StartSurfaceDrag;
	canActivateWithSpace: () => boolean;
	onMove: (next: CanvasItemPosition) => void;
	onParamsChange: (patch: Partial<DesignItemParams>) => void;
	onContentChange: (patch: Partial<ItemContent>) => void;
	selectedCanvasElement: CanvasElementKey | null;
	onSelectCanvasElement?: (key: CanvasElementKey | null) => void;
}) {
	const p = withParamDefaults(item.params);
	const bounds = productSpec.dimensionBounds;
	const w = p.finishedWidthMm;
	const h = p.finishedHeightMm;
	const editableRegion = deriveEditableRegionMm(item.materialType, item.params);
	const visual = item.content.canvasVisual ?? {};
	const fixMethod = resolveFixMethodForItem(
		item.materialType,
		p.wovenTaxonomy?.fixMethod,
	);
	const sewGeom = computeSewGuideGeometryMm({
		widthMm: w,
		heightMm: h,
		fixMethod,
		foldBackMm: p.foldBackMm,
		seamAllowanceMm: p.seamAllowanceMm,
		sewGuideOffsetMm: p.sewGuideOffsetMm,
	});

	const printableRegion = hasPrintableEditableRegion(editableRegion, w, h);
	const allowContentEdit = printableRegion && selected && (guidesEditable || liteMode);
	const selectedTextField = allowContentEdit && selectedCanvasElement
		? (CANVAS_TEXT_FIELDS[selectedCanvasElement] ?? null)
		: null;
	const previewImages = resolveCanvasPreviewImages(item.content, productSpec, {
		material: p.material,
		baseColorHex: visual.baseColor,
	});
	const effectiveMaterialTextureUrl =
		previewImages.materialTextureUrl ??
		(materials
			? resolveMaterialTextureUrl(materials, {
					materialId: p.materialId,
					materialName: p.material,
				})
			: undefined);
	const labelBg =
		visual.baseColor ??
		inferBaseColorFromMaterial(p.material) ??
		(item.materialType === "single_end_care_label" ? "#fafafa" : "#f5f2eb");
	const darkLabel = isDarkBaseColor(labelBg);
	/** 实缝预览：材料色 + 织纹示意填充（无上传/后台材料图时回退） */
	const weaveFill =
		previewMode === "sewn" && !effectiveMaterialTextureUrl
			? [
					`repeating-linear-gradient(90deg, color-mix(in srgb, ${labelBg} 88%, #000) 0 1px, transparent 1px 3px)`,
					`repeating-linear-gradient(0deg, color-mix(in srgb, ${labelBg} 92%, #fff) 0 1px, transparent 1px 4px)`,
				].join(", ")
			: null;
	const labelBgStyle: CSSProperties = {
		backgroundColor: labelBg,
	};
	if (weaveFill) {
		labelBgStyle.backgroundImage = weaveFill;
	}
	if (previewImages.colorSwatchUrl) {
		labelBgStyle.boxShadow = `inset 0 0 0 9999px color-mix(in srgb, ${labelBg} 55%, transparent)`;
		labelBgStyle.backgroundImage = [
			weaveFill,
			`url(${previewImages.colorSwatchUrl})`,
		]
			.filter(Boolean)
			.join(", ");
		labelBgStyle.backgroundSize = weaveFill ? "auto, cover" : "cover";
	}

	const pxPerMm = CANVAS_PX_PER_MM * Math.max(zoom, 0.01);

	const startGuideDrag = (
		e: SurfacePointer,
		kind: "fold" | "sew",
	) => {
		if (!guidesEditable || e.button !== 0 || !e.isPrimary) return;
		const rect = e.currentTarget.parentElement?.getBoundingClientRect();
		if (!rect) return;

		startSurfaceDrag(e, (ev) => {
			const localX = (ev.clientX - rect.left) / pxPerMm;
			const localY = (ev.clientY - rect.top) / pxPerMm;
			if (kind === "fold") {
				const ratio = Math.min(0.85, Math.max(0.15, localY / h));
				onParamsChange({ foldLineRatio: ratio });
				return;
			}
			const edge = sewGuideEdgeForFix(
				p.wovenTaxonomy?.fixMethod ??
					(item.materialType === "double_end_main_label" ? "double_end_sew" : "top_sew"),
			);
			const raw =
				edge === "bottom"
					? h - localY
					: edge === "left"
						? localX
						: edge === "right"
							? w - localX
							: localY;
			const limit = edge === "left" || edge === "right" ? w * 0.4 : h * 0.4;
			onParamsChange({ sewGuideOffsetMm: Math.min(limit, Math.max(0, raw)) });
		});
	};

	const startResize = (e: SurfacePointer, edge: ResizeEdge) => {
		if (!frameEditable || e.button !== 0 || !e.isPrimary) return;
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

		startSurfaceDrag(e, (ev) => {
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
		});
	};

	const startMoveDrag = (e: SurfacePointer) => {
		if (e.button !== 0 || !e.isPrimary) return;
		const { clientX, clientY } = e;
		let moved = false;

		const started = startSurfaceDrag(e, (ev) => {
			const dx = ev.clientX - clientX;
			const dy = ev.clientY - clientY;
			if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
			moved = true;
			onMove({
				xMm: Math.round((originMm.xMm + dx / pxPerMm) * 10) / 10,
				yMm: Math.round((originMm.yMm + dy / pxPerMm) * 10) / 10,
			});
		});
		if (started && !selected) onSelect();
	};

	const handleClass =
		"absolute z-30 box-border h-2.5 w-2.5 border border-line/70 bg-paper";

	const dimLabel = `${Number(w.toFixed(1))}×${Number(h.toFixed(1))} mm`;
	const invZoom = Math.min(1.6, Math.max(1, 1 / Math.max(zoom, 0.25)));
	const outlineWidthPx = multiItem ? Math.ceil(2 * invZoom) : 2;
	const outlineOffsetPx = Math.min(3.5, (multiItem ? 2.5 : 1.5) * invZoom);
	const selectedShadow = `0 ${6 * invZoom}px ${18 * invZoom}px -${4 * invZoom}px rgba(37, 36, 34, 0.22)`;
	const composedBoxShadow =
		selected && multiItem
			? [labelBgStyle.boxShadow, selectedShadow].filter(Boolean).join(", ")
			: labelBgStyle.boxShadow;

	return (
		<div className="relative">
			{liteMode || frameEditable ? (
				<div
					className="pointer-events-none absolute right-0 top-full z-30 flex origin-top-right items-center gap-1.5"
					style={{
						marginTop:
							previewMode === "spec" ? (showDimensions ? 36 : 24) : 8,
						transform: `scale(${1 / Math.max(zoom, 0.01)})`,
					}}
				>
					{multiItem && selected ? (
						<span
							data-canvas-selected-badge
							className="pointer-events-none whitespace-nowrap rounded-sm bg-brick px-1.5 py-1 text-[10px] font-medium leading-none text-paper shadow-sm"
						>
							当前选中 · {LABEL_KIND_LABELS[suiteRoleFor(item.materialType)]}
						</span>
					) : null}
					<div
						data-item-move-handle
						title={`拖动 ${item.name}`}
						aria-hidden
						className={`pointer-events-auto flex h-7 w-8 cursor-move select-none items-center justify-center rounded-sm border transition-colors ${
							selected
								? "border-brick bg-brick text-paper shadow-sm hover:bg-brick/90"
								: "border-line bg-paper/90 text-brown/70 hover:border-brown/60 hover:bg-linen hover:text-ink"
						}`}
						onPointerDown={startMoveDrag}
					>
						<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor">
							<path d="M3 5.5h10M3 8h10M3 10.5h10" strokeLinecap="round" />
						</svg>
					</div>
				</div>
			) : null}
		<div
			role="button"
			tabIndex={0}
			data-canvas-item
			data-canvas-active={selected ? "" : undefined}
			aria-label={`${item.name} ${dimLabel}`}
			onClick={(e) => {
				if (!selected && e.button === 0 && !isCanvasControl(e.target)) {
					onSelect();
				}
			}}
			onKeyDown={(e) => {
				if (e.target === e.currentTarget && e.key === "Enter") {
					e.preventDefault();
					if (!selected) onSelect();
				}
			}}
			onKeyUp={(e) => {
				if (e.target === e.currentTarget && e.key === " " && canActivateWithSpace()) {
					e.preventDefault();
					if (!selected) onSelect();
				}
			}}
			className={`relative isolate block border p-0 text-left ${selected ? "border-brick/75" : "cursor-pointer border-line/60 transition-opacity hover:border-brown/60 hover:opacity-100"} ${dimmed ? "opacity-40" : multiItem && !selected ? "opacity-75" : ""} ${visual.surfaceFinish === "哑膜" ? "shadow-inner" : ""} ${darkLabel ? "text-paper" : "text-ink"}`}
			style={{
				width: mmToPx(w),
				height: mmToPx(h),
				...labelBgStyle,
				boxShadow: composedBoxShadow,
				outline: selected
					? `${outlineWidthPx}px solid var(--color-brick)`
					: undefined,
				outlineOffset: selected ? `${outlineOffsetPx}px` : undefined,
				borderRadius: 0,
				color: darkLabel ? "#f5f2eb" : undefined,
			}}
		>
			{previewMode === "sewn" && effectiveMaterialTextureUrl ? (
				<div
					data-canvas-material-texture
					data-texture-url={effectiveMaterialTextureUrl}
					aria-hidden
					className="pointer-events-none absolute inset-0"
					style={{
						backgroundImage: `url(${effectiveMaterialTextureUrl})`,
						backgroundSize: "cover",
						backgroundPosition: "center",
						mixBlendMode: darkLabel ? "soft-light" : "multiply",
						opacity: darkLabel ? 0.42 : 0.72,
					}}
				/>
			) : null}
			{Boolean(visual.borderFrame) &&
			printableRegion &&
			editableRegion.width > 2 &&
			editableRegion.height > 2 ? (
				<div
					data-canvas-border-frame
					aria-hidden
					className="pointer-events-none absolute border"
					style={{
						left: mmToPx(editableRegion.left + 0.8),
						top: mmToPx(editableRegion.top + 0.8),
						width: mmToPx(Math.max(0, editableRegion.width - 1.6)),
						height: mmToPx(Math.max(0, editableRegion.height - 1.6)),
						borderColor:
							visual.borderFrameColor &&
							/^#[0-9a-f]{6}$/i.test(visual.borderFrameColor.trim())
								? visual.borderFrameColor.trim()
								: darkLabel
									? "rgba(251,250,246,0.58)"
									: "rgba(37,36,34,0.45)",
					}}
				/>
			) : null}
			<SpecAnnotationOverlay
				params={item.params}
				visible={showGuides && previewMode === "spec"}
				showExternalDimensions={showDimensions}
			/>
			{showDimensions && previewMode === "sewn" ? (
				<span
					data-canvas-chrome="dimension"
					className={`pointer-events-none absolute top-0 left-full z-30 whitespace-nowrap text-[10px] font-medium tabular-nums text-[#b91c1c] ${selected ? "ml-3.5" : "ml-2"}`}
					aria-hidden
				>
					{dimLabel}
				</span>
			) : null}
			{showGuides && previewMode === "spec" ? (
				<>
					<div
						className="pointer-events-none absolute bg-ink/[0.04]"
						style={{
							left: 0,
							top: 0,
							width: mmToPx(w),
							height: mmToPx(editableRegion.top),
						}}
						aria-hidden
					/>
					<div
						className="pointer-events-none absolute bg-ink/[0.04]"
						style={{
							left: 0,
							top: mmToPx(editableRegion.top + editableRegion.height),
							width: mmToPx(w),
							height: mmToPx(
								Math.max(0, h - editableRegion.top - editableRegion.height),
							),
						}}
						aria-hidden
					/>
					<div
						className="pointer-events-none absolute bg-ink/[0.04]"
						style={{
							left: 0,
							top: mmToPx(editableRegion.top),
							width: mmToPx(editableRegion.left),
							height: mmToPx(editableRegion.height),
						}}
						aria-hidden
					/>
					<div
						className="pointer-events-none absolute bg-ink/[0.04]"
						style={{
							left: mmToPx(editableRegion.left + editableRegion.width),
							top: mmToPx(editableRegion.top),
							width: mmToPx(
								Math.max(0, w - editableRegion.left - editableRegion.width),
							),
							height: mmToPx(editableRegion.height),
						}}
						aria-hidden
					/>
					<div
						className="pointer-events-none absolute border border-dashed"
						style={{
							left: mmToPx(editableRegion.left),
							top: mmToPx(editableRegion.top),
							width: mmToPx(editableRegion.width),
							height: mmToPx(editableRegion.height),
							borderColor: darkLabel
								? GUIDE_COLORS.safeArea.strokeDark
								: GUIDE_COLORS.safeArea.stroke,
						}}
						aria-label={`可编辑区 ${editableRegion.width.toFixed(1)}×${editableRegion.height.toFixed(1)} mm`}
					>
						{editableRegion.width >= 14 && editableRegion.height >= 10 ? (
							<span
								data-editable-region-tag
								style={{
									color: darkLabel
										? GUIDE_COLORS.safeArea.strokeDark
										: GUIDE_COLORS.safeArea.stroke,
									backgroundColor: labelBg,
								}}
								className="pointer-events-none absolute -top-[4.5px] left-1 px-0.5 text-[6.5px] leading-none"
							>
								可印区
							</span>
						) : null}
					</div>
				</>
			) : null}
			{showGuides && previewMode === "sewn" ? (
				<>
					<SewGuideOverlaySvg
						geometry={sewGeom}
						widthMm={w}
						heightMm={h}
						pixelWidth={mmToPx(w)}
						pixelHeight={mmToPx(h)}
						darkSurface={darkLabel}
						showSeamGuides={showSewGuides}
					/>
					{guidesEditable &&
					(sewGeom.edge === "top" ||
						sewGeom.edge === "bottom" ||
						sewGeom.edge === "left" ||
						sewGeom.edge === "right") ? (
						<div
							data-guide-handle="sew"
							role="slider"
							aria-label={`车缝边偏移 ${Math.round(sewGeom.stitchInsetMm * 10) / 10} mm`}
							title={`车缝边偏移 ${Math.round(sewGeom.stitchInsetMm * 10) / 10} mm`}
							onPointerDown={(e) => startGuideDrag(e, "sew")}
							className={`absolute z-20 ${
								sewGeom.edge === "left" || sewGeom.edge === "right"
									? "inset-y-1 w-3 cursor-col-resize"
									: "inset-x-1 h-3 cursor-row-resize"
							}`}
							style={
								sewGeom.edge === "left"
									? { left: mmToPx(sewGeom.stitchInsetMm), transform: "translateX(-50%)" }
									: sewGeom.edge === "right"
										? { right: mmToPx(sewGeom.stitchInsetMm), transform: "translateX(50%)" }
										: sewGeom.edge === "bottom"
											? { bottom: mmToPx(sewGeom.stitchInsetMm), transform: "translateY(50%)" }
											: { top: mmToPx(sewGeom.stitchInsetMm), transform: "translateY(-50%)" }
							}
						/>
					) : null}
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
			{printableRegion && <div
				className="absolute overflow-hidden"
				style={{
					left: mmToPx(editableRegion.left),
					top: mmToPx(editableRegion.top),
					width: mmToPx(editableRegion.width),
					height: mmToPx(editableRegion.height),
				}}
			>
				<EditableRegionContent
					item={item}
					productSpec={productSpec}
					widthMm={editableRegion.width}
					heightMm={editableRegion.height}
					pxPerMm={pxPerMm}
					editable={allowContentEdit}
					logoImageUrl={previewImages.logoUrl}
					darkSurface={darkLabel}
					selectedElement={selectedCanvasElement}
					onSelectElement={(key) => onSelectCanvasElement?.(key)}
					selectedTextField={selectedTextField}
					onSelectTextField={(field) => {
						if (field !== "logoNote" && field !== selectedCanvasElement) {
							onSelectCanvasElement?.(field);
						}
					}}
					onContentChange={onContentChange}
				/>
			</div>}
		</div>
		</div>
	);
}
