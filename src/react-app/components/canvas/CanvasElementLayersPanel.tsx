import type { DesignItemRecord } from "../../../shared/design";
import {
	bumpZIndex,
	CANVAS_ELEMENT_LABELS,
	listPresentCanvasElementKeys,
	resolveCanvasElements,
	type CanvasElementKey,
} from "../../../shared/canvas-element-layout";
import { canvasContentPolicy } from "../../../shared/customer-canvas-policy";
import { deriveEditableRegionMm } from "../../../shared/canvas-editable-region";
import type { ItemContent } from "../../../shared/item-content";
import { missingCustomerFieldCodes } from "../../../shared/item-definition";
import { resolveCanvasPreviewImages } from "../../../shared/param-images";
import type { ProductTypeSpec } from "../../../shared/product-types";
import { withParamDefaults } from "../../../shared/item-params";

interface Props {
	item: DesignItemRecord;
	productSpec: ProductTypeSpec;
	selectedKey: CanvasElementKey | null;
	onSelectKey: (key: CanvasElementKey | null) => void;
	onContentChange: (patch: Partial<ItemContent>) => void;
}

export function CanvasElementLayersPanel({
	item,
	productSpec,
	selectedKey,
	onSelectKey,
	onContentChange,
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

	function bump(key: CanvasElementKey, direction: "forward" | "back") {
		onContentChange({
			canvasElements: bumpZIndex(
				{ ...elements, ...c.canvasElements },
				key,
				direction,
			),
		});
	}

	const frontIndex = 0;
	const backIndex = layerKeys.length - 1;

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
						const selected = selectedKey === key;
						const atFront = idx === frontIndex;
						const atBack = idx === backIndex;
						return (
							<li
								key={key}
								className={`flex items-center gap-1 rounded-[var(--radius-sm)] border px-1.5 py-1 ${
									selected
										? "border-brick/50 bg-linen"
										: "border-line/80 bg-paper"
								}`}
							>
								<button
									type="button"
									className="min-w-0 flex-1 truncate text-left text-[length:var(--text-mark)] text-ink"
									onClick={() => onSelectKey(key)}
								>
									{CANVAS_ELEMENT_LABELS[key]}
								</button>
								<div className="flex shrink-0 gap-0.5">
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
							</li>
						);
					})}
				</ul>
			)}
		</section>
	);
}