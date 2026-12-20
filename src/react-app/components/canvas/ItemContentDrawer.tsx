import { isCareLabelType, type MaterialType } from "../../../shared/catalog";
import type { ItemContent } from "../../../shared/item-content";
import {
	GARMENT_FABRIC_PRESETS,
	findGarmentFabricPreset,
} from "../../../shared/garment-fabric-presets";
import {
	buildGarmentFabricPresetPatch,
	customerDeviatedFromGarmentFabricPreset,
	FABRIC_PRESET_OVERWRITE_CONFIRM_MESSAGE,
} from "../../../shared/garment-fabric-apply";
import { buildRestoreDismissedCareCoreSlotsPatch } from "../../../shared/canvas-element-layout";
import { canvasContentPolicy } from "../../../shared/customer-canvas-policy";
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
 * 短文案、图片与预设图标在「元素」面板编辑。
 */
export function ItemContentDrawer({
	materialType,
	content,
	onChange,
	saving,
}: ItemContentDrawerProps) {
	const showComposition = isCareLabelType(materialType);
	const showHangtagNote = false;
	const fabricDeviated = customerDeviatedFromGarmentFabricPreset(content);

	function applyFabricPreset(id: string) {
		if (!id) return;
		const preset = findGarmentFabricPreset(id);
		if (!preset) return;
		const hasManualTriple =
			!content.garmentFabricPresetId &&
			(content.composition.trim() !== "" ||
				(content.careTextZh?.trim() ?? "") !== "" ||
				(content.careSymbols?.length ?? 0) > 0);
		const needsConfirm =
			customerDeviatedFromGarmentFabricPreset(content) || hasManualTriple;
		if (needsConfirm && !window.confirm(FABRIC_PRESET_OVERWRITE_CONFIRM_MESSAGE)) {
			return;
		}
		const policy = canvasContentPolicy(materialType);
		const restore = buildRestoreDismissedCareCoreSlotsPatch(
			content,
			policy,
			["composition", "careTextZh", "careSymbols"],
		);
		onChange({
			...restore,
			...buildGarmentFabricPresetPatch(preset),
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
						{fabricDeviated ? (
							<p className="text-[length:var(--text-mark)] text-brick/90">
								已偏离当前面料推荐的成分、中文护理或符号组；换预设前会提示确认。
							</p>
						) : null}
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
						<label className="block">
							<span className="text-brown">中文护理说明（可改）</span>
							<textarea
								rows={5}
								className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
								value={content.careTextZh ?? ""}
								onChange={(e) =>
									onChange({ careTextZh: e.target.value })
								}
							/>
						</label>
						<p className="text-brown/75">
							款号、尺码、英文护理与产地等请在画布文字槽手填；不随面料预设自动覆盖。
						</p>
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