import { isCareLabelType, type MaterialType } from "../../../shared/catalog";
import type { ItemContent } from "../../../shared/item-content";
import {
	GARMENT_FABRIC_PRESETS,
	findGarmentFabricPreset,
} from "../../../shared/garment-fabric-presets";
import type { ProductTypeSpec } from "../../../shared/product-types";

interface ItemContentDrawerProps {
	materialType: MaterialType;
	content: ItemContent;
	productSpec?: ProductTypeSpec;
	onChange: (patch: Partial<ItemContent>) => void;
	saving?: boolean;
}

/**
 * 右侧只留「画布不好做」的补充输入：洗标长文案等。
 * 短文案、Logo/图标上传在「元素」列表行内编辑。
 */
export function ItemContentDrawer({
	materialType,
	content,
	onChange,
	saving,
}: ItemContentDrawerProps) {
	const showComposition = isCareLabelType(materialType);
	const showHangtagNote = false;

	function applyFabricPreset(id: string) {
		const preset = findGarmentFabricPreset(id);
		if (!preset) return;
		onChange({
			composition: preset.composition,
			careSymbols: [...preset.careSymbols],
			garmentFabricPresetId: preset.id,
		});
	}

	return (
		<div className="flex flex-col gap-3 text-[length:var(--text-mark)]">
			{saving ? (
				<p className="text-brown" aria-live="polite">
					保存中…
				</p>
			) : null}

			<section className="space-y-2">
				<p className="font-medium text-ink">文案补充</p>
				{showComposition ? (
					<>
						<label className="block">
							<span className="text-brown">成衣面料预设</span>
							<select
								className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
								value={content.garmentFabricPresetId ?? ""}
								onChange={(e) => applyFabricPreset(e.target.value)}
							>
								<option value="">选择预设带出成分/洗涤…</option>
								{GARMENT_FABRIC_PRESETS.map((f) => (
									<option key={f.id} value={f.id}>
										{f.label}
									</option>
								))}
							</select>
						</label>
						<label className="block">
							<span className="text-brown">成分（可改）</span>
							<textarea
								rows={4}
								className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
								value={content.composition}
								onChange={(e) =>
									onChange({ composition: e.target.value })
								}
							/>
						</label>
					</>
				) : null}
				{showHangtagNote ? (
					<label className="block">
						<span className="text-brown">吊牌备注 / 反面说明</span>
						<textarea
							rows={3}
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={content.logoNote}
							onChange={(e) =>
								onChange({ logoNote: e.target.value })
							}
						/>
					</label>
				) : null}
				{!showComposition && !showHangtagNote ? (
					<p className="text-brown/80">
						品牌与短文案请在画布标签内直接改。
					</p>
				) : null}
			</section>

		</div>
	);
}
