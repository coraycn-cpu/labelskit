import type { DesignItemRecord } from "../../../shared/design";
import {
	bumpZIndex,
	buildAddCustomerImagePatch,
	buildAddPresetIconPatch,
	buildAddTextSlotPatch,
	buildRemoveCanvasElementPatch,
	canvasElementIsDeletable,
	CANVAS_ELEMENT_LABELS,
	canvasElementPanelKind,
	extraIconParamKey,
	extraIconSlotIdFromElementKey,
	formatCanvasElementPosition,
	isExtraIconElementKey,
	isPresetIconElementKey,
	isTextSlotElementKey,
	labelForCanvasElementKey,
	listPresentCanvasElementKeys,
	MAX_EXTRA_ICON_SLOTS,
	MAX_PRESET_ICON_SLOTS,
	MAX_TEXT_SLOTS,
	ordinalWithinPanelKind,
	presetIconSlotIdFromElementKey,
	resolveCanvasElements,
	textSlotIdFromElementKey,
	type CanvasElementKey,
	type CanvasElementPanelKind,
	type CoreCanvasElementKey,
} from "../../../shared/canvas-element-layout";
import { CANVAS_ELEMENT_KIND_UI } from "../../../shared/canvas-element-kind";
import {
	findPresetIconDefinition,
	presetIconsForLabelKind,
} from "../../../shared/canvas-preset-icons";
import { canvasContentPolicy } from "../../../shared/customer-canvas-policy";
import { deriveEditableRegionMm } from "../../../shared/canvas-editable-region";
import type { ItemContent } from "../../../shared/item-content";
import { CARE_SYMBOL_LABELS } from "../../../shared/item-content";
import { missingCustomerFieldCodes, primaryLogoImageParamKey } from "../../../shared/item-definition";
import { resolveCanvasPreviewImages } from "../../../shared/param-images";
import type { ProductTypeSpec } from "../../../shared/product-types";
import { resolveLabelKind } from "../../../shared/woven-taxonomy";
import { withParamDefaults } from "../../../shared/item-params";
import { InlineParamImageControl } from "./InlineParamImageControl";
import { PresetIconGlyph } from "./PresetIconGlyph";

interface Props {
	item: DesignItemRecord;
	productSpec: ProductTypeSpec;
	selectedKey: CanvasElementKey | null;
	onSelectKey: (key: CanvasElementKey | null) => void;
	onContentChange: (patch: Partial<ItemContent>) => void;
	projectId?: string;
	itemId?: string;
	onUploadFlowComplete?: () => void;
}

const TEXT_FIELDS: Partial<
	Record<CoreCanvasElementKey, keyof Pick<ItemContent, "logoText" | "brandName" | "composition" | "sizeLabel">>
> = {
	logoText: "logoText",
	brandName: "brandName",
	composition: "composition",
	sizeLabel: "sizeLabel",
};

const PANEL_KIND_LABELS: Record<CanvasElementPanelKind, string> = {
	text: "文字",
	image: "图片",
	presetIcon: "预设图标",
};

const PANEL_KIND_ORDER: CanvasElementPanelKind[] = [
	"text",
	"image",
	"presetIcon",
];

export function CanvasElementLayersPanel({
	item,
	productSpec,
	selectedKey,
	onSelectKey,
	onContentChange,
	projectId,
	itemId,
	onUploadFlowComplete,
}: Props) {
	const c = item.content;
	const mt = item.materialType;
	const policy = canvasContentPolicy(mt);
	const labelKind = resolveLabelKind(mt);
	const p = withParamDefaults(item.params);
	const editableRegion = deriveEditableRegionMm(mt, item.params);
	const previewImages = resolveCanvasPreviewImages(c, productSpec, {
		material: p.material,
		baseColorHex: c.canvasVisual?.baseColor,
	});
	const hasLogoImage = Boolean(previewImages.logoUrl);
	const missing = missingCustomerFieldCodes(item.params, c, productSpec);
	const ctx = {
		policy,
		hasLogoImage,
		logoImageRequired: missing.has("logo_image"),
	};

	const layerKeys = listPresentCanvasElementKeys(
		c,
		mt,
		editableRegion.width,
		editableRegion.height,
		ctx,
		hasLogoImage,
		missing.has("logo_image"),
	);

	const elements = resolveCanvasElements(
		c,
		mt,
		editableRegion.width,
		editableRegion.height,
		policy,
		hasLogoImage,
		missing.has("logo_image"),
	);

	const logoParamKey = primaryLogoImageParamKey(productSpec);
	const uploadReady = Boolean(projectId && itemId && onUploadFlowComplete);
	const textSlotCount = layerKeys.filter(
		(k) => canvasElementPanelKind(k) === "text",
	).length;
	const presetCatalog = presetIconsForLabelKind(labelKind);
	const extraImageSlots = layerKeys.filter(isExtraIconElementKey).length;

	function bump(key: CanvasElementKey, direction: "forward" | "back") {
		onContentChange({
			canvasElements: bumpZIndex(
				{ ...elements, ...c.canvasElements },
				key,
				direction,
			),
		});
	}

	function addText() {
		if (
			policy.logoText !== false &&
			c.dismissedCanvasElementKeys?.includes("logoText") &&
			!layerKeys.includes("logoText")
		) {
			onContentChange({
				dismissedCanvasElementKeys: (
					c.dismissedCanvasElementKeys ?? []
				).filter((k) => k !== "logoText"),
			});
			onSelectKey("logoText");
			return;
		}
		const patch = buildAddTextSlotPatch(
			c,
			mt,
			editableRegion.width,
			editableRegion.height,
			policy,
			hasLogoImage,
			missing.has("logo_image"),
		);
		if (Object.keys(patch).length === 0) return;
		onContentChange(patch);
		const ids = patch.textSlotIds;
		const newId = ids?.length ? ids[ids.length - 1] : undefined;
		if (newId) onSelectKey(`text:${newId}` as CanvasElementKey);
	}

	function addImage() {
		if (policy.logoImage) {
			const logoDismissed =
				c.dismissedCanvasElementKeys?.includes("logoImage");
			if (!layerKeys.includes("logoImage") && logoDismissed) {
				onContentChange({
					dismissedCanvasElementKeys: (
						c.dismissedCanvasElementKeys ?? []
					).filter((k) => k !== "logoImage"),
				});
				onSelectKey("logoImage");
				return;
			}
			if (layerKeys.includes("logoImage")) {
				const patch = buildAddCustomerImagePatch(
					c,
					mt,
					editableRegion.width,
					editableRegion.height,
					policy,
					hasLogoImage,
					missing.has("logo_image"),
				);
				if (Object.keys(patch).length === 0) return;
				onContentChange(patch);
				const ids = patch.extraIconSlotIds;
				const newId = ids?.length ? ids[ids.length - 1] : undefined;
				if (newId) {
					onSelectKey(`extraIcon:${newId}` as CanvasElementKey);
				}
				return;
			}
			onSelectKey("logoImage");
			return;
		}
		const patch = buildAddCustomerImagePatch(
			c,
			mt,
			editableRegion.width,
			editableRegion.height,
			policy,
			hasLogoImage,
			missing.has("logo_image"),
		);
		if (Object.keys(patch).length === 0) return;
		onContentChange(patch);
		const ids = patch.extraIconSlotIds;
		const newId = ids?.length ? ids[ids.length - 1] : undefined;
		if (newId) {
			onSelectKey(`extraIcon:${newId}` as CanvasElementKey);
		}
	}

	function insertPreset(presetIconId: string) {
		const patch = buildAddPresetIconPatch(
			c,
			mt,
			editableRegion.width,
			editableRegion.height,
			policy,
			hasLogoImage,
			missing.has("logo_image"),
			presetIconId,
		);
		if (Object.keys(patch).length === 0) return;
		onContentChange(patch);
		const ids = patch.presetIconSlotIds;
		const newId = ids?.length ? ids[ids.length - 1] : undefined;
		if (newId) {
			onSelectKey(`presetIcon:${newId}` as CanvasElementKey);
		}
	}

	const frontIndex = 0;
	const backIndex = layerKeys.length - 1;

	function rowMainContent(key: CanvasElementKey) {
		if (key === "logoImage" && logoParamKey && uploadReady) {
			return (
				<InlineParamImageControl
					projectId={projectId!}
					itemId={itemId!}
					paramKey={logoParamKey}
					content={c}
					onUpdated={onUploadFlowComplete!}
					emptyLabel="上传图片"
					replaceLabel="更换"
				/>
			);
		}
		if (isExtraIconElementKey(key) && uploadReady) {
			const slotId = extraIconSlotIdFromElementKey(key);
			return (
				<InlineParamImageControl
					projectId={projectId!}
					itemId={itemId!}
					paramKey={extraIconParamKey(slotId)}
					content={c}
					onUpdated={onUploadFlowComplete!}
					emptyLabel="上传图片"
					replaceLabel="更换"
				/>
			);
		}
		if (isTextSlotElementKey(key)) {
			const slotId = textSlotIdFromElementKey(key);
			const value = c.textSlotText?.[slotId] ?? "";
			return (
				<input
					className="min-w-0 w-full border border-line/60 bg-paper px-1 py-px text-[8px] text-ink"
					value={value}
					onPointerDown={(e) => e.stopPropagation()}
					onFocus={() => onSelectKey(key)}
					onChange={(e) =>
						onContentChange({
							textSlotText: {
								...(c.textSlotText ?? {}),
								[slotId]: e.target.value,
							},
						})
					}
				/>
			);
		}
		if (isPresetIconElementKey(key)) {
			const slotId = presetIconSlotIdFromElementKey(key);
			const presetId = c.presetIconBySlot?.[slotId];
			const def = presetId
				? findPresetIconDefinition(presetId)
				: undefined;
			return (
				<span className="flex min-w-0 flex-1 items-center gap-1 truncate text-[length:var(--text-mark)] text-ink">
					{def ? (
						<span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-line/60 bg-paper">
							<PresetIconGlyph presetIconId={presetId!} />
						</span>
					) : null}
					{def?.label ?? "预设图标"}
				</span>
			);
		}
		const textField = TEXT_FIELDS[key as CoreCanvasElementKey];
		if (textField) {
			const value = c[textField] as string;
			const isLong = textField === "composition";
			const sharedClass =
				"min-w-0 w-full border border-line/60 bg-paper px-1 py-px text-[8px] leading-snug text-ink";
			return isLong ? (
				<textarea
					rows={1}
					className={`${sharedClass} resize-none`}
					value={value}
					onPointerDown={(e) => e.stopPropagation()}
					onFocus={() => onSelectKey(key)}
					onChange={(e) =>
						onContentChange({ [textField]: e.target.value })
					}
				/>
			) : (
				<input
					className={sharedClass}
					value={value}
					onPointerDown={(e) => e.stopPropagation()}
					onFocus={() => onSelectKey(key)}
					onChange={(e) =>
						onContentChange({ [textField]: e.target.value })
					}
				/>
			);
		}
		if (key === "careSymbols") {
			const care = c.careSymbols
				.map((s) => CARE_SYMBOL_LABELS[s] ?? s)
				.join(" ");
			return (
				<span className="min-w-0 flex-1 truncate text-[length:var(--text-mark)] text-brown">
					{care || "画布点选洗涤符号"}
				</span>
			);
		}
		return (
			<span className="min-w-0 flex-1 truncate text-[length:var(--text-mark)] text-ink">
				{labelForCanvasElementKey(
					key,
					ordinalWithinPanelKind(layerKeys, key),
				)}
			</span>
		);
	}

	function removeLayer(key: CanvasElementKey) {
		const patch = buildRemoveCanvasElementPatch(
			c,
			key,
			ctx,
			logoParamKey,
		);
		if (Object.keys(patch).length === 0) return;
		onContentChange(patch);
		if (selectedKey === key) onSelectKey(null);
	}

	function selectRowFromBackground(
		e: React.PointerEvent,
		key: CanvasElementKey,
	) {
		if (
			(e.target as HTMLElement).closest(
				"input, textarea, select, button, a, [data-layer-control]",
			)
		) {
			return;
		}
		e.preventDefault();
		onSelectKey(key);
	}

	function renderLayerRow(key: CanvasElementKey, idx: number) {
		const rect = elements[key];
		const selected = selectedKey === key;
		const atFront = idx === frontIndex;
		const atBack = idx === backIndex;
		const deletable = canvasElementIsDeletable(key, ctx);
		const kind = canvasElementPanelKind(key);
		const kindUi = CANVAS_ELEMENT_KIND_UI[kind];
		const typeLabel = labelForCanvasElementKey(
			key,
			ordinalWithinPanelKind(layerKeys, key),
		);
		const layerBtn =
			"rounded border border-line/70 px-1 py-px text-[8px] leading-tight text-brown hover:border-brick disabled:opacity-35";
		return (
			<li
				key={key}
				role="button"
				tabIndex={0}
				className={`cursor-pointer rounded-[var(--radius-sm)] border px-1 py-0.5 outline-none focus-visible:ring-1 focus-visible:ring-brick/35 ${
					selected ? kindUi.rowSelected : kindUi.rowIdle
				}`}
				onPointerDown={(e) => selectRowFromBackground(e, key)}
				onKeyDown={(e) => {
					if (e.key === "Enter" || e.key === " ") {
						e.preventDefault();
						onSelectKey(key);
					}
				}}
			>
				<div className="flex items-center gap-1">
					<div className="flex min-w-0 flex-1 flex-col gap-px">
						<div className="flex items-center gap-1 text-left">
							<span
								className={`shrink-0 text-[8px] font-medium ${kindUi.kindBadge}`}
							>
								{typeLabel}
							</span>
							{rect ? (
								<span className="min-w-0 truncate text-[8px] text-brown/70">
									{formatCanvasElementPosition(rect)}
								</span>
							) : null}
						</div>
						<div className="min-w-0">{rowMainContent(key)}</div>
					</div>
					<div
						className="flex shrink-0 flex-row flex-wrap justify-end gap-px"
						data-layer-control=""
					>
						{deletable ? (
							<button
								type="button"
								title="删除图层"
								className={layerBtn}
								onClick={(e) => {
									e.stopPropagation();
									removeLayer(key);
								}}
							>
								删除
							</button>
						) : null}
						<button
							type="button"
							title="前移（更靠前）"
							disabled={atFront}
							className={layerBtn}
							onClick={(e) => {
								e.stopPropagation();
								bump(key, "forward");
							}}
						>
							前移
						</button>
						<button
							type="button"
							title="后移（更靠后）"
							disabled={atBack}
							className={layerBtn}
							onClick={(e) => {
								e.stopPropagation();
								bump(key, "back");
							}}
						>
							后移
						</button>
					</div>
				</div>
			</li>
		);
	}

	const keysByKind = Object.fromEntries(
		PANEL_KIND_ORDER.map((kind) => [
			kind,
			layerKeys.filter((k) => canvasElementPanelKind(k) === kind),
		]),
	) as Record<CanvasElementPanelKind, CanvasElementKey[]>;

	return (
		<section className="space-y-2">
			<div className="flex items-baseline justify-between gap-2">
				<p className="font-medium text-ink">元素</p>
				<span className="text-[10px] text-brown/80">上层在上</span>
			</div>
			<p className="text-[9px] leading-snug text-brown/80">
				虚线安全区内可拖动、缩放与调整叠序；区内所见即印刷内容。
			</p>

			{layerKeys.length === 0 ? (
				<p className="text-[length:var(--text-mark)] text-brown">
					当前标种无可编辑元素
				</p>
			) : (
				<ul className="flex flex-col gap-0.5">
					{layerKeys.map((key, idx) => renderLayerRow(key, idx))}
				</ul>
			)}

			{PANEL_KIND_ORDER.map((kind) => {
				const keys = keysByKind[kind];
				return (
					<div
						key={kind}
						className="space-y-1 border-t border-line/50 pt-2"
					>
						<p className="text-[10px] font-medium text-brown">
							{PANEL_KIND_LABELS[kind]}
							{keys.length > 0 ? (
								<span className="font-normal text-brown/70">
									{" "}
									· {keys.length} 项
								</span>
							) : null}
						</p>

						{kind === "text" ? (
							<button
								type="button"
								className="w-full rounded-[var(--radius-sm)] border border-dashed border-line px-2 py-1 text-[length:var(--text-mark)] text-brown hover:border-brick hover:text-ink"
								disabled={textSlotCount >= MAX_TEXT_SLOTS}
								onClick={() => addText()}
							>
								添加文字
							</button>
						) : null}

						{kind === "image" ? (
							<div className="space-y-0.5">
								<button
									type="button"
									className="w-full rounded-[var(--radius-sm)] border border-dashed border-line px-2 py-1 text-[length:var(--text-mark)] text-brown hover:border-brick hover:text-ink"
									disabled={
										policy.logoImage
											? layerKeys.includes("logoImage") &&
												extraImageSlots >=
													MAX_EXTRA_ICON_SLOTS
											: extraImageSlots >=
													MAX_EXTRA_ICON_SLOTS
									}
									onClick={() => addImage()}
								>
									添加图片
								</button>
								<p className="text-[9px] text-brown/75">
									客户图片（非 Logo 文案）；必传位与附加图各独立图层，最多{" "}
									{MAX_EXTRA_ICON_SLOTS + (policy.logoImage ? 1 : 0)}{" "}
									张。
								</p>
							</div>
						) : null}

						{kind === "presetIcon" ? (
							<div className="space-y-1">
								<p className="text-[9px] text-brown/75">
									{labelKind === "main"
										? "主唛可插入 ® 与线条；不展示洗水符号。"
										: "点选插入图标，每项单独图层。"}
								</p>
								<div className="flex flex-wrap gap-1">
									{presetCatalog.map((preset) => (
										<button
											key={preset.id}
											type="button"
											title={preset.label}
											className="flex h-8 min-w-[2.25rem] items-center justify-center rounded border border-line/80 bg-paper px-1 text-[length:var(--text-mark)] text-ink hover:border-brick"
											onClick={() =>
												insertPreset(preset.id)
											}
										>
											<span className="inline-flex h-6 w-6 items-center justify-center">
												<PresetIconGlyph
													presetIconId={preset.id}
												/>
											</span>
										</button>
									))}
								</div>
								<p className="text-[9px] text-brown/65">
									已插入 {keys.filter(isPresetIconElementKey).length} /{" "}
									{MAX_PRESET_ICON_SLOTS}
									{keys.includes("careSymbols")
										? "（含洗标默认洗涤符号组）"
										: ""}
								</p>
							</div>
						) : null}
					</div>
				);
			})}

			{layerKeys.includes("logoImage") &&
			!logoParamKey &&
			uploadReady ? (
				<p className="text-[9px] text-ochre">
					本标种未配置图片上传参数（{CANVAS_ELEMENT_LABELS.logoImage}）。
				</p>
			) : null}
		</section>
	);
}