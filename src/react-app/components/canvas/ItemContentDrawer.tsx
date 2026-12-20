import { isCareLabelType, type MaterialType } from "../../../shared/catalog";
import type { ItemContent } from "../../../shared/item-content";
import {
	GARMENT_FABRIC_PRESETS,
	findGarmentFabricPreset,
} from "../../../shared/garment-fabric-presets";
import {
	buildGarmentFabricPresetPatch,
	contentHasManualCareBeforePreset,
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
		const needsConfirm =
			customerDeviatedFromGarmentFabricPreset(content) ||
			contentHasManualCareBeforePreset(content);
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
				<p className="font-medium text-ink">
					{showComposition ? "护理预设" : "文案补充"}
				</p>
				{showComposition ? (
					<>
						<p className="text-[9px] leading-snug text-brown/75">
							选择标题即可应用成分、护理说明和可打印符号组。
						</p>
						<div className="grid grid-cols-2 gap-1">
							{GARMENT_FABRIC_PRESETS.map((f) => {
								const active =
									content.garmentFabricPresetId === f.id;
								return (
									<button
										key={f.id}
										type="button"
										aria-pressed={active}
										className={`rounded-[var(--radius-sm)] border px-2 py-1 text-left text-[length:var(--text-mark)] ${
											active
												? "border-brick bg-brick/10 text-ink"
												: "border-line bg-paper text-brown hover:border-brick"
										}`}
										onClick={() => applyFabricPreset(f.id)}
									>
										{f.label}
									</button>
								);
							})}
						</div>
						{fabricDeviated ? (
							<p className="text-[length:var(--text-mark)] text-brick/90">
								已修改当前预设内容；再次点选预设标题可恢复推荐值。
							</p>
						) : null}
						<p className="text-brown/75">
							成分与护理正文请在画布文字元素中双击修改；款号、尺码、英文护理与产地可添加文字元素。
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