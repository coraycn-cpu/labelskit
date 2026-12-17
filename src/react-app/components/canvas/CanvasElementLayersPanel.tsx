import type { DesignItemRecord } from "../../../shared/design";
import { isCareLabelType } from "../../../shared/catalog";
import {
	bumpZIndex,
	buildAddExtraIconPatch,
	CANVAS_ELEMENT_LABELS,
	extraIconParamKey,
	extraIconSlotIdFromElementKey,
	formatCanvasElementPosition,
	isExtraIconElementKey,
	labelForCanvasElementKey,
	listPresentCanvasElementKeys,
	MAX_EXTRA_ICON_SLOTS,
	resolveCanvasElements,
	type CanvasElementKey,
	type CoreCanvasElementKey,
} from "../../../shared/canvas-element-layout";
import { canvasContentPolicy } from "../../../shared/customer-canvas-policy";
import { deriveEditableRegionMm } from "../../../shared/canvas-editable-region";
import type { ItemContent } from "../../../shared/item-content";
import {
	CARE_SYMBOL_LABELS,
} from "../../../shared/item-content";
import { missingCustomerFieldCodes, primaryLogoImageParamKey } from "../../../shared/item-definition";
import { resolveCanvasPreviewImages } from "../../../shared/param-images";
import type { ProductTypeSpec } from "../../../shared/product-types";
import { withParamDefaults } from "../../../shared/item-params";
import { InlineParamImageControl } from "./InlineParamImageControl";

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

function canAddExtraIcons(
	materialType: DesignItemRecord["materialType"],
	policy: ReturnType<typeof canvasContentPolicy>,
): boolean {
	if (policy.logoImage) return true;
	return isCareLabelType(materialType);
}

function extraIconOrdinal(
	layerKeys: CanvasElementKey[],
	key: CanvasElementKey,
): number | undefined {
	if (!isExtraIconElementKey(key)) return undefined;
	let n = 0;
	for (const k of layerKeys) {
		if (!isExtraIconElementKey(k)) continue;
		if (k === key) return n;
		n += 1;
	}
	return undefined;
}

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
	const extraIconCount = layerKeys.filter(isExtraIconElementKey).length;
	const showAddIcon = canAddExtraIcons(mt, policy);

	function bump(key: CanvasElementKey, direction: "forward" | "back") {
		onContentChange({
			canvasElements: bumpZIndex(
				{ ...elements, ...c.canvasElements },
				key,
				direction,
			),
		});
	}

	function addIcon() {
		const patch = buildAddExtraIconPatch(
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
					emptyLabel="上传 Logo"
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
					emptyLabel="上传图标"
					replaceLabel="更换"
				/>
			);
		}
		const textField = TEXT_FIELDS[key as CoreCanvasElementKey];
		if (textField) {
			const value = c[textField] as string;
			const isLong = textField === "composition";
			const sharedClass =
				"min-w-0 flex-1 border border-line/60 bg-paper px-1 py-0.5 text-[length:var(--text-mark)] text-ink";
			return isLong ? (
				<textarea
					rows={2}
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
					{care || "洗涤符号（画布点选）"}
				</span>
			);
		}
		return (
			<span className="min-w-0 flex-1 truncate text-[length:var(--text-mark)] text-ink">
				{labelForCanvasElementKey(
					key,
					extraIconOrdinal(layerKeys, key),
				)}
			</span>
		);
	}

	return (
		<section className="space-y-1.5">
			<div className="flex items-baseline justify-between gap-2">
				<p className="font-medium text-ink">元素</p>
				<span className="text-[10px] text-brown/80">上层在上</span>
			</div>
			{layerKeys.length === 0 ? (
				<p className="text-[length:var(--text-mark)] text-brown">
					当前标种无可编辑元素
				</p>
			) : (
				<ul className="flex flex-col gap-0.5">
					{layerKeys.map((key, idx) => {
						const rect = elements[key];
						const selected = selectedKey === key;
						const atFront = idx === frontIndex;
						const atBack = idx === backIndex;
						const typeLabel = labelForCanvasElementKey(
							key,
							extraIconOrdinal(layerKeys, key),
						);
						return (
							<li
								key={key}
								className={`rounded-[var(--radius-sm)] border px-1.5 py-1 ${
									selected
										? "border-brick/50 bg-linen"
										: "border-line/80 bg-paper"
								}`}
							>
								<button
									type="button"
									className="mb-0.5 flex w-full items-center gap-1 text-left"
									onClick={() => onSelectKey(key)}
								>
									<span className="shrink-0 text-[9px] text-brown">
										{typeLabel}
									</span>
									{rect ? (
										<span className="ml-auto shrink-0 text-[9px] text-brown/75">
											{formatCanvasElementPosition(rect)}
										</span>
									) : null}
								</button>
								<div className="flex items-center gap-1">
									{rowMainContent(key)}
									<div className="flex shrink-0 flex-col gap-0.5">
										<button
											type="button"
											title="前移（更靠前）"
											disabled={atFront}
											className="rounded border border-line px-1 py-0.5 text-[9px] text-brown hover:border-brick disabled:opacity-35"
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
											className="rounded border border-line px-1 py-0.5 text-[9px] text-brown hover:border-brick disabled:opacity-35"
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
					})}
				</ul>
			)}
			{showAddIcon ? (
				<div className="space-y-0.5 pt-0.5">
					<button
						type="button"
						className="w-full rounded-[var(--radius-sm)] border border-dashed border-line px-2 py-1 text-[length:var(--text-mark)] text-brown hover:border-brick hover:text-ink"
						disabled={extraIconCount >= MAX_EXTRA_ICON_SLOTS}
						onClick={() => addIcon()}
					>
						添加图标
					</button>
					<p className="text-[9px] text-brown/75">
						附加图标最多 {MAX_EXTRA_ICON_SLOTS}{" "}
						个（洗涤符号图、小标等），每项独立图层与上传位。
					</p>
				</div>
			) : null}
			{layerKeys.includes("logoImage") &&
			!logoParamKey &&
			uploadReady ? (
				<p className="text-[9px] text-ochre">
					本标种未配置 Logo 上传参数（{CANVAS_ELEMENT_LABELS.logoImage}）。
				</p>
			) : null}
		</section>
	);
}