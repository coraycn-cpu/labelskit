import {
	useEffect,
	useMemo,
	useRef,
	useState,
	type CSSProperties,
	type PointerEvent,
} from "react";
import type { DesignItemRecord } from "../../../shared/design";
import {
	canvasElementPanelKind,
	clampElementRect,
	elementRectOutsideEditableRegion,
	extraIconParamKey,
	extraIconSlotIdFromElementKey,
	freeTextSlotFontSizeMm,
	isExtraIconElementKey,
	isPresetIconElementKey,
	isTextSlotElementKey,
	presetIconSlotIdFromElementKey,
	textSlotIdFromElementKey,
	type CanvasElementKey,
	type CanvasElementRect,
	canvasElementIsVisible,
	resolveCanvasElements,
} from "../../../shared/canvas-element-layout";
import { CANVAS_ELEMENT_KIND_UI } from "../../../shared/canvas-element-kind";
import { findParamImage, paramImageFileUrl } from "../../../shared/param-images";
import { canvasContentPolicy } from "../../../shared/customer-canvas-policy";
import { washLabelCompositionProvided, type ItemContent } from "../../../shared/item-content";
import { CARE_SYMBOL_LABELS } from "../../../shared/care-symbols";
import {
	glyphForCareSymbol,
	presetIconIdForCareSymbol,
} from "../../../shared/care-symbol-glyphs";
import { PresetIconGlyph } from "./PresetIconGlyph";
import {
	effectiveCareSymbols,
	effectiveContentText,
	missingCustomerFieldCodes,
} from "../../../shared/item-definition";
import { CANVAS_PX_PER_MM } from "../../../shared/canvas-ui";
import type { ProductTypeSpec } from "../../../shared/product-types";
import {
	fitSingleLineFontSizeMm,
	resolveFontOption,
	resolveTextStyle,
	textStyleToCss,
	type TextStyleField,
} from "../../../shared/text-styles";

type ResizeEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
type ElementPointer = PointerEvent<HTMLDivElement>;

const ELEMENT_FIELD: Partial<Record<CanvasElementKey, TextStyleField>> = {
	logoText: "logoText",
	brandName: "brandName",
	composition: "composition",
	careTextZh: "careTextZh",
	sizeLabel: "sizeLabel",
};

function mmToPx(mm: number): number {
	return mm * CANVAS_PX_PER_MM;
}

function isCanvasTextElementKey(key: CanvasElementKey): boolean {
	if (isTextSlotElementKey(key)) return true;
	return (
		key === "logoText" ||
		key === "brandName" ||
		key === "composition" ||
		key === "careTextZh" ||
		key === "sizeLabel"
	);
}

function elementChromeClass(
	key: CanvasElementKey,
	opts: { missing: boolean; selected: boolean },
): string {
	const kind = canvasElementPanelKind(key);
	const ui = CANVAS_ELEMENT_KIND_UI[kind];
	if (opts.selected) return ui.selectedRing;
	if (opts.missing) return ui.missingOutline;
	return "";
}

interface Props {
	item: DesignItemRecord;
	productSpec: ProductTypeSpec;
	widthMm: number;
	heightMm: number;
	pxPerMm: number;
	editable: boolean;
	/** 洗标分区虚线等版式引导（规格线稿）；实缝效果下隐藏 */
	showLayoutGuides?: boolean;
	logoImageUrl?: string;
	darkSurface?: boolean;
	selectedElement: CanvasElementKey | null;
	onSelectElement: (key: CanvasElementKey | null) => void;
	selectedTextField: TextStyleField | null;
	onSelectTextField: (field: TextStyleField | null) => void;
	onContentChange: (patch: Partial<ItemContent>) => void;
}

export function EditableRegionContent({
	item,
	productSpec,
	widthMm,
	heightMm,
	pxPerMm,
	editable,
	showLayoutGuides = false,
	logoImageUrl,
	darkSurface = false,
	selectedElement,
	onSelectElement,
	selectedTextField,
	onSelectTextField,
	onContentChange,
}: Props) {
	const c = item.content;
	const mt = item.materialType;
	const policy = canvasContentPolicy(mt);
	const missing = missingCustomerFieldCodes(
		item.params,
		c,
		productSpec,
	);
	const hasLogoImage = Boolean(logoImageUrl);
	const elements = useMemo(
		() =>
			resolveCanvasElements(
				c,
				mt,
				widthMm,
				heightMm,
				policy,
				hasLogoImage,
				missing.has("logo_image"),
			),
		[c, mt, widthMm, heightMm, policy, hasLogoImage, missing],
	);

	const displayLogoText = effectiveContentText(c, "logoText");
	const displayBrand = effectiveContentText(c, "brandName");
	const displayComposition = effectiveContentText(c, "composition");
	const displayCareTextZh = effectiveContentText(c, "careTextZh");
	const displaySize = effectiveContentText(c, "sizeLabel");
	const storedCareSymbols = Array.isArray(c.careSymbols)
		? c.careSymbols
		: [];
	const careSymbols = effectiveCareSymbols(c);
	const care = careSymbols
		.map((s) => CARE_SYMBOL_LABELS[s] ?? s)
		.join(" ");

	const secondary = darkSurface ? "text-paper/85" : "text-brown";
	const primary = darkSurface ? "text-paper" : "text-ink";

	function patchElement(key: CanvasElementKey, rect: CanvasElementRect) {
		const clamped = clampElementRect(rect, widthMm, heightMm, {
			presetGlyph: isPresetIconElementKey(key),
		});
		onContentChange({
			canvasElements: {
				[key]: clamped,
			},
		});
	}

	const [editingKey, setEditingKey] = useState<CanvasElementKey | null>(null);
	const editingRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(
		null,
	);

	function captureEditingRef(
		el: HTMLInputElement | HTMLTextAreaElement | null,
	) {
		editingRef.current = el;
	}

	useEffect(() => {
		if (editingKey && editingRef.current) {
			editingRef.current.focus();
		}
	}, [editingKey]);

	function selectElement(key: CanvasElementKey | null) {
		onSelectElement(key);
		if (key !== editingKey) {
			if (editingKey === "composition") editingRef.current?.blur();
			setEditingKey(null);
		}
	}

	function beginTextEdit(key: CanvasElementKey) {
		if (!editable || !isCanvasTextElementKey(key)) return;
		onSelectElement(key);
		setEditingKey(key);
	}

	const dragRef = useRef<{
		pointerId: number;
		target: HTMLDivElement;
		x: number;
		y: number;
		key: CanvasElementKey;
		rect: CanvasElementRect;
		edge?: ResizeEdge;
		pxPerMm: number;
		moved: boolean;
	} | null>(null);

	useEffect(() => {
		if (!editable) return;
		const cancelDrag = () => {
			const drag = dragRef.current;
			dragRef.current = null;
			if (drag?.target.hasPointerCapture(drag.pointerId)) {
				drag.target.releasePointerCapture(drag.pointerId);
			}
		};
		window.addEventListener("blur", cancelDrag);
		return () => {
			window.removeEventListener("blur", cancelDrag);
			cancelDrag();
		};
	}, [editable]);

	function startDrag(
		e: ElementPointer,
		key: CanvasElementKey,
		rect: CanvasElementRect,
		edge?: ResizeEdge,
	) {
		if (!editable || e.button !== 0 || !e.isPrimary || dragRef.current) return;
		e.stopPropagation();
		e.preventDefault();
		e.currentTarget.setPointerCapture(e.pointerId);
		dragRef.current = {
			pointerId: e.pointerId,
			target: e.currentTarget,
			x: e.clientX,
			y: e.clientY,
			key,
			rect,
			edge,
			pxPerMm,
			moved: false,
		};
		if (!edge) selectElement(key);
	}

	function moveDrag(e: ElementPointer) {
		const drag = dragRef.current;
		if (!editable || drag?.pointerId !== e.pointerId) return;
		const dxPx = e.clientX - drag.x;
		const dyPx = e.clientY - drag.y;
		if (!drag.moved && Math.hypot(dxPx, dyPx) < 3) return;
		drag.moved = true;
		const dx = dxPx / drag.pxPerMm;
		const dy = dyPx / drag.pxPerMm;
		const { rect, key, edge } = drag;
		const { xMm, yMm, widthMm, heightMm } = rect;
		const nextWidth = edge?.includes("e") ? widthMm + dx
			: edge?.includes("w") ? widthMm - dx : widthMm;
		const nextHeight = edge?.includes("s") ? heightMm + dy
			: edge?.includes("n") ? heightMm - dy : heightMm;
		patchElement(key, {
			...rect,
			xMm: !edge || edge.includes("w") ? xMm + dx : xMm,
			yMm: !edge || edge.includes("n") ? yMm + dy : yMm,
			widthMm: nextWidth,
			heightMm: nextHeight,
		});
	}

	function endDrag(e: ElementPointer) {
		if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
	}

	function fieldCss(
		field: TextStyleField,
		fitOpts?: { value: string; rect: CanvasElementRect },
	): CSSProperties {
		let resolved = resolveTextStyle(
			c.textStyles,
			c.companyPresetContent?.textStyles,
			field,
		);
		if (fitOpts) {
			resolved = {
				...resolved,
				fontSizeMm: fitSingleLineFontSizeMm(
					resolved.fontSizeMm,
					fitOpts.value,
					fitOpts.rect.widthMm,
					fitOpts.rect.heightMm,
				),
			};
		}
		const css = textStyleToCss(resolved, CANVAS_PX_PER_MM);
		const hasOwnColor =
			Boolean(c.textStyles?.[field]?.color) ||
			Boolean(c.companyPresetContent?.textStyles?.[field]?.color);
		if (darkSurface && !hasOwnColor) {
			css.color = "#f5f2eb";
		}
		return css;
	}

	const careLayout = mt === "single_end_care_label";
	const elementVisibilityCtx = {
		policy,
		hasLogoImage,
		logoImageRequired: missing.has("logo_image"),
	};
	const sortedKeys = (
		Object.keys(elements) as CanvasElementKey[]
	)
		.filter((key) =>
			canvasElementIsVisible(key, elementVisibilityCtx, c),
		)
		.sort((a, b) => (elements[a]?.zIndex ?? 0) - (elements[b]?.zIndex ?? 0));

	const handleClass =
		"absolute z-20 box-border h-1.5 w-1.5 border border-line/75 bg-paper";

	function renderResizeHandles(key: CanvasElementKey, rect: CanvasElementRect) {
		if (!editable || selectedElement !== key) return null;
		const edges: ResizeEdge[] = ["nw", "ne", "sw", "se"];
		const pos: Record<ResizeEdge, string> = {
			nw: "left-0 top-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize",
			ne: "right-0 top-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize",
			sw: "bottom-0 left-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize",
			se: "right-0 bottom-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize",
			n: "",
			s: "",
			e: "",
			w: "",
		};
		return edges.map((edge) => (
			<div
				key={edge}
				data-resize-handle="element"
				className={`${handleClass} ${pos[edge]}`}
				onPointerDown={(e) => startDrag(e, key, rect, edge)}
			/>
		));
	}

	function elementBox(
		key: CanvasElementKey,
		rect: CanvasElementRect,
		children: React.ReactNode,
		opts?: { missing?: boolean; cursor?: string },
	) {
		const selected =
			selectedElement === key ||
			(ELEMENT_FIELD[key] != null &&
				selectedTextField === ELEMENT_FIELD[key]);
		const isPreset = isPresetIconElementKey(key);
		return (
			<div
				key={key}
				data-canvas-element={key}
				className={`absolute ${isPreset ? "overflow-visible" : "overflow-hidden"} ${opts?.cursor ?? (editable ? "cursor-move" : "")} ${elementChromeClass(key, {
					missing: Boolean(opts?.missing),
					selected,
				})}`}
				style={{
					left: mmToPx(rect.xMm),
					top: mmToPx(rect.yMm),
					width: mmToPx(rect.widthMm),
					height: mmToPx(rect.heightMm),
					zIndex: rect.zIndex,
				}}
				onPointerDown={(e) => {
					if (e.target instanceof Element && e.target.closest(
						"[data-resize-handle], input, textarea, select, button, [contenteditable]:not([contenteditable=false])",
					)) return;
					startDrag(e, key, rect);
				}}
				onDoubleClick={(e) => {
					if (!editable || e.target instanceof Element && e.target.closest("input, textarea")) return;
					e.stopPropagation();
					beginTextEdit(key);
				}}
				onClick={(e) => {
					if (editable) e.stopPropagation();
				}}
			>
				{children}
				{renderResizeHandles(key, rect)}
			</div>
		);
	}

	const selectedOutside =
		selectedElement != null &&
		elements[selectedElement] != null &&
		elementRectOutsideEditableRegion(
			elements[selectedElement]!,
			widthMm,
			heightMm,
		);

	return (
		<div
			className={`relative h-full w-full ${primary} ${editable ? "" : "pointer-events-none"}`}
			onPointerMove={moveDrag}
			onPointerUp={endDrag}
			onPointerCancel={endDrag}
			onLostPointerCapture={endDrag}
		>
			{editable && selectedOutside ? (
				<p
					className="pointer-events-none absolute inset-x-0 bottom-0 z-30 bg-paper/90 px-1 py-0.5 text-center text-[7px] leading-tight text-ochre"
					role="status"
				>
					部分内容超出安全区，印刷时可能被裁切。
				</p>
			) : null}
			{careLayout && showLayoutGuides ? (
				<>
					<div
						className="pointer-events-none absolute inset-x-1 border-t border-dashed border-line/40"
						style={{ top: "25%" }}
						aria-hidden
					/>
					<div
						className="pointer-events-none absolute inset-x-1 border-t border-dashed border-line/40"
						style={{ top: "50%" }}
						aria-hidden
					/>
					<div
						className="pointer-events-none absolute inset-x-1 border-t border-dashed border-line/40"
						style={{ top: "75%" }}
						aria-hidden
					/>
				</>
			) : null}

			{sortedKeys.map((key) => {
				const rect = elements[key];
				if (!rect) return null;

				if (key === "logoImage") {
					if (policy.logoImage === false) return null;
					if (!logoImageUrl) {
						if (!missing.has("logo_image")) return null;
						return elementBox(
							key,
							rect,
							<span className="flex h-full w-full items-center justify-center text-center text-[8px] text-brick">
								须上传图片
							</span>,
							{ missing: true },
						);
					}
					return elementBox(
						key,
						rect,
						<img
							src={logoImageUrl}
							alt=""
							className="h-full w-full object-contain"
							draggable={false}
						/>,
					);
				}

				if (isExtraIconElementKey(key)) {
					const slotId = extraIconSlotIdFromElementKey(key);
					const asset = findParamImage(c, extraIconParamKey(slotId));
					const iconUrl = asset
						? paramImageFileUrl(asset.assetKey)
						: undefined;
					if (!iconUrl) {
						return elementBox(
							key,
							rect,
							<span className="flex h-full w-full items-center justify-center text-center text-[7px] text-brown">
								上传图片
							</span>,
						);
					}
					return elementBox(
						key,
						rect,
						<img
							src={iconUrl}
							alt=""
							className="h-full w-full object-contain"
							draggable={false}
						/>,
					);
				}

				if (isTextSlotElementKey(key)) {
					const slotId = textSlotIdFromElementKey(key);
					const value = c.textSlotText?.[slotId] ?? "";
					const slotStyle = c.textSlotStyles?.[slotId];
					const hasExplicitSize = slotStyle?.fontSizeMm != null;
					const textSlotCss: CSSProperties = {
						fontFamily: slotStyle?.fontFamily
							? resolveFontOption(slotStyle.fontFamily).cssFamily
							: undefined,
						fontSize: hasExplicitSize
							? mmToPx(Math.max(0.8, slotStyle.fontSizeMm!))
							: rect.fitText === true
								? mmToPx(freeTextSlotFontSizeMm(rect, value))
								: undefined,
						lineHeight:
							hasExplicitSize || rect.fitText === true ? 1 : undefined,
						fontWeight: slotStyle?.bold ? 700 : 400,
						color: slotStyle?.color || undefined,
					};
					return elementBox(
						key,
						rect,
						editable ? (
							editingKey === key ? (
								<input
									ref={captureEditingRef}
									className="h-full w-full border-0 bg-transparent p-0 text-center outline-none"
									value={value}
									style={textSlotCss}
									placeholder="文字"
									onPointerDown={(e) => e.stopPropagation()}
									onBlur={() => setEditingKey(null)}
									onKeyDown={(e) => {
										if (e.key === "Escape") setEditingKey(null);
									}}
									onChange={(e) =>
										onContentChange({
											textSlotText: {
												...(c.textSlotText ?? {}),
												[slotId]: e.target.value,
											},
										})
									}
								/>
							) : (
								<span style={textSlotCss} className="pointer-events-none flex h-full w-full items-center justify-center truncate px-0.5 text-center">
									{value || "文字"}
								</span>
							)
						) : (
							<span style={textSlotCss} className="flex h-full w-full items-center justify-center truncate px-0.5 text-center">
								{value || "文字"}
							</span>
						),
					);
				}

				if (isPresetIconElementKey(key)) {
					const slotId = presetIconSlotIdFromElementKey(key);
					const presetId = c.presetIconBySlot?.[slotId];
					if (!presetId) return null;
					return elementBox(
						key,
						rect,
						<PresetIconGlyph
							presetIconId={presetId}
							color={c.presetIconColors?.[slotId]}
						/>,
					);
				}

				if (key === "logoText" && policy.logoText !== false) {
					const field = "logoText";
					return elementBox(
						key,
						rect,
						editable ? (
							editingKey === key ? (
								<input
									ref={captureEditingRef}
									className="h-full w-full border-0 bg-transparent p-0 text-center outline-none"
									style={fieldCss(field)}
									value={c.logoText}
									placeholder={displayLogoText || "文字"}
									onPointerDown={(e) => e.stopPropagation()}
									onFocus={() => onSelectTextField(field)}
									onBlur={() => setEditingKey(null)}
									onKeyDown={(e) => {
										if (e.key === "Escape") setEditingKey(null);
									}}
									onChange={(e) =>
										onContentChange({ logoText: e.target.value })
									}
								/>
							) : (
								<span
									className="pointer-events-none flex h-full w-full items-center justify-center truncate px-0.5 text-center tracking-wide"
									style={fieldCss(field)}
								>
									{displayLogoText || "文字"}
								</span>
							)
						) : (
							<span
								className="flex h-full w-full items-center justify-center truncate px-0.5 text-center tracking-wide"
								style={fieldCss(field)}
							>
								{displayLogoText || "文字"}
							</span>
						),
						{ missing: missing.has("logo_text") },
					);
				}

				if (key === "brandName" && policy.brandName) {
					const field = "brandName";
					return elementBox(
						key,
						rect,
						editable ? (
							editingKey === key ? (
								<input
									ref={captureEditingRef}
									className="h-full w-full border-0 bg-transparent p-0 text-center outline-none"
									style={fieldCss(field)}
									value={c.brandName}
									onPointerDown={(e) => e.stopPropagation()}
									onFocus={() => onSelectTextField(field)}
									onBlur={() => setEditingKey(null)}
									onKeyDown={(e) => {
										if (e.key === "Escape") setEditingKey(null);
									}}
									onChange={(e) =>
										onContentChange({ brandName: e.target.value })
									}
								/>
							) : (
								<span
									className="pointer-events-none flex h-full w-full items-center justify-center truncate px-0.5 text-center"
									style={fieldCss(field)}
								>
									{displayBrand}
								</span>
							)
						) : (
							<span
								className="flex h-full w-full items-center justify-center truncate px-0.5 text-center"
								style={fieldCss(field)}
							>
								{displayBrand}
							</span>
						),
						{
							missing:
								missing.has("brand_name") ||
								missing.has("brand_logo_text"),
						},
					);
				}

				if (key === "composition" && policy.composition) {
					const field = "composition";
					const composition = washLabelCompositionProvided(c) ? c.composition : "";
					return elementBox(
						key,
						rect,
						editable ? (
							editingKey === key ? (
								<textarea
									ref={captureEditingRef}
									className="h-full w-full resize-none border-0 bg-transparent p-0 text-center text-[9px] leading-snug outline-none"
									style={fieldCss(field)}
									defaultValue={composition}
									aria-label="画布洗标成分"
									rows={3}
									onPointerDown={(e) => e.stopPropagation()}
									onFocus={() => onSelectTextField(field)}
									onBlur={(e) => {
										if (e.currentTarget.value !== composition) {
											onContentChange({ composition: e.currentTarget.value });
										}
										setEditingKey(null);
									}}
									onKeyDown={(e) => {
										if (e.nativeEvent.isComposing) return;
										if (e.key === "Escape") e.currentTarget.value = composition;
										else if (e.key !== "Enter" || e.shiftKey) return;
										e.preventDefault();
										e.currentTarget.blur();
									}}
								/>
							) : (
								<span
									className="pointer-events-none flex h-full w-full items-center justify-center px-0.5 text-center text-[9px] leading-snug"
									style={fieldCss(field)}
								>
									<span className="line-clamp-6 break-words">
										{displayComposition}
									</span>
								</span>
							)
						) : (
							<span
								className="flex h-full w-full items-center justify-center px-0.5 text-center text-[9px] leading-snug"
								style={fieldCss(field)}
							>
								<span className="line-clamp-6 break-words">
									{displayComposition}
								</span>
							</span>
						),
						{ missing: missing.has("composition") },
					);
				}

				if (key === "careTextZh" && policy.careTextZh) {
					const field = "careTextZh";
					return elementBox(
						key,
						rect,
						editable ? (
							editingKey === key ? (
								<textarea
									ref={captureEditingRef}
									className="h-full w-full resize-none border-0 bg-transparent p-0 text-center text-[8px] leading-snug outline-none"
									style={fieldCss(field)}
									value={c.careTextZh ?? ""}
									rows={4}
									onPointerDown={(e) => e.stopPropagation()}
									onFocus={() => onSelectTextField(field)}
									onBlur={() => setEditingKey(null)}
									onKeyDown={(e) => {
										if (e.key === "Escape") setEditingKey(null);
									}}
									onChange={(e) =>
										onContentChange({ careTextZh: e.target.value })
									}
								/>
							) : (
								<span
									className="pointer-events-none flex h-full w-full items-center justify-center px-0.5 text-center text-[8px] leading-snug whitespace-pre-wrap"
									style={fieldCss(field)}
								>
									<span className="line-clamp-8 break-words">
										{displayCareTextZh || "中文护理说明"}
									</span>
								</span>
							)
						) : (
							<span
								className="flex h-full w-full items-center justify-center px-0.5 text-center text-[8px] leading-snug whitespace-pre-wrap"
								style={fieldCss(field)}
							>
								<span className="line-clamp-8 break-words">
									{displayCareTextZh}
								</span>
							</span>
						),
						{ missing: false },
					);
				}

				if (key === "sizeLabel" && policy.sizeLabel) {
					const field = "sizeLabel";
					const sizeStyle = fieldCss(field, {
						value: displaySize,
						rect,
					});
					return elementBox(
						key,
						rect,
						editable ? (
							editingKey === key ? (
								<input
									ref={captureEditingRef}
									className="h-full w-full border-0 bg-transparent p-0 text-center outline-none"
									style={fieldCss(field, {
										value: c.sizeLabel,
										rect,
									})}
									value={c.sizeLabel}
									onPointerDown={(e) => e.stopPropagation()}
									onFocus={() => onSelectTextField(field)}
									onBlur={() => setEditingKey(null)}
									onKeyDown={(e) => {
										if (e.key === "Escape") setEditingKey(null);
									}}
									onChange={(e) =>
										onContentChange({ sizeLabel: e.target.value })
									}
								/>
							) : (
								<span
									className="pointer-events-none flex h-full w-full items-center justify-center truncate px-0.5 text-center"
									style={sizeStyle}
								>
									{displaySize}
								</span>
							)
						) : (
							<span
								className="flex h-full w-full items-center justify-center truncate px-0.5 text-center"
								style={sizeStyle}
							>
								{displaySize}
							</span>
						),
						{ missing: missing.has("size_label") },
					);
				}

				if (key === "careSymbols" && policy.careSymbols) {
					const activeSymbols =
						storedCareSymbols.length > 0
							? storedCareSymbols
							: careSymbols;
					return elementBox(
						key,
						rect,
						<div className="flex h-full w-full items-center justify-center overflow-hidden p-0.5">
							<div
								className={`flex h-full w-full items-center justify-center gap-[2%] ${missing.has("care_symbols") ? "text-brick" : primary}`}
							>
								{activeSymbols.length > 0 ? (
									activeSymbols.map((sym) => {
										const presetId =
											presetIconIdForCareSymbol(sym);
										return presetId ? (
											<span
												key={sym}
												className="inline-flex aspect-square max-h-full shrink-0 items-center justify-center"
												style={{
													width: `${Math.min(
														18,
														94 /
															activeSymbols.length,
													)}%`,
												}}
												title={
													CARE_SYMBOL_LABELS[sym] ?? sym
												}
											>
												<PresetIconGlyph
													presetIconId={presetId}
													className="h-full w-full"
												/>
											</span>
										) : (
											<span
												key={sym}
												className="text-[7px]"
											>
												{glyphForCareSymbol(sym) ??
													CARE_SYMBOL_LABELS[sym] ??
													sym}
											</span>
										);
									})
								) : (
									<span
										className={`text-[8px] ${secondary}`}
									>
										洗涤符号组
									</span>
								)}
							</div>
							{!editable && care ? (
								<span
									className={`sr-only ${secondary}`}
									aria-hidden
								>
									{care}
								</span>
							) : null}
						</div>,
						{ missing: missing.has("care_symbols") },
					);
				}

				return null;
			})}
		</div>
	);
}