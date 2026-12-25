import type { MaterialType } from "../../shared/catalog";
import type { DesignItemParams } from "../../shared/design";
import type {
	ParameterPresetRecord,
	ParameterSchemaRecord,
} from "../../shared/template-admin";
import { getProductTypeSpec } from "../../shared/product-types";

/** 进画布前客户仅需填写的「必须表单」项 */
export interface ProductParamDraft {
	quantity: number;
	targetLanguages: string;
}

interface ProductParamFieldsProps {
	materialType: MaterialType;
	itemDefaults: DesignItemParams;
	extras: {
		expandedSizeLabel: string;
		defaultLanguages: string;
		leadTimeLabel: string;
		process: string;
	};
	draft: ProductParamDraft;
	onChange: (next: ProductParamDraft) => void;
	parameterSchema?: ParameterSchemaRecord | null;
}

function foldLabel(foldMethod: string): string {
	return foldMethod;
}

export function ProductParamFields({
	materialType,
	itemDefaults,
	extras,
	draft,
	onChange,
}: ProductParamFieldsProps) {
	const spec = getProductTypeSpec(materialType);
	const formStats = spec.params.filter((p) => p.editSurface === "form");

	function patch(partial: Partial<ProductParamDraft>) {
		onChange({ ...draft, ...partial });
	}

	const showLanguages = materialType === "single_end_care_label";

	return (
		<div className="space-y-4">
			<fieldset className="space-y-2 border-0 p-0">
				<legend className="text-[length:var(--text-mark)] text-brown">
					空白标规格（由后台模板锁定，确保与大货生产一致）
				</legend>
				<p className="text-[length:var(--text-meta)] text-brown/90">
					{spec.summary}
				</p>
				<dl className="grid gap-2 text-[length:var(--text-body)] sm:grid-cols-2">
					<div>
						<dt className="text-[length:var(--text-mark)] text-brown">
							材质 / 带材
						</dt>
						<dd className="text-ink">{itemDefaults.material}</dd>
					</div>
					<div>
						<dt className="text-[length:var(--text-mark)] text-brown">
							成品尺寸
						</dt>
						<dd className="text-ink">
							{itemDefaults.finishedWidthMm} × {itemDefaults.finishedHeightMm}{" "}
							mm
						</dd>
					</div>
					<div>
						<dt className="text-[length:var(--text-mark)] text-brown">
							展开尺寸
						</dt>
						<dd className="text-ink">{extras.expandedSizeLabel}</dd>
					</div>
					<div>
						<dt className="text-[length:var(--text-mark)] text-brown">折法</dt>
						<dd className="text-ink">{foldLabel(itemDefaults.foldMethod)}</dd>
					</div>
					<div>
						<dt className="text-[length:var(--text-mark)] text-brown">工艺</dt>
						<dd className="text-ink">{extras.process}</dd>
					</div>
					<div className="sm:col-span-2">
						<dt className="text-[length:var(--text-mark)] text-brown">
							车缝位
						</dt>
						<dd className="text-ink">{itemDefaults.sewPlacement}</dd>
					</div>
				</dl>
				<p className="text-[length:var(--text-mark)] text-ochre">
					折位、车缝固定方式与成品尺寸由模板统一锁定；进入画板后可自由编辑文字、Logo、底色与护理符号。
				</p>
			</fieldset>

			<fieldset className="space-y-2 border-0 p-0">
				<legend className="text-[length:var(--text-mark)] text-brown">
					必须表单（共 {formStats.length} 项中的下单项）
				</legend>
				<div>
					<dt className="text-[length:var(--text-mark)] text-brown">数量</dt>
					<dd>
						<input
							type="number"
							min={itemDefaults.moq}
							step={10}
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={draft.quantity}
							onChange={(e) =>
								patch({
									quantity: Math.max(
										itemDefaults.moq,
										Number(e.target.value) || itemDefaults.moq,
									),
								})
							}
						/>
					</dd>
				</div>
				{showLanguages ? (
					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">
							语言版本（洗水标）
						</span>
						<input
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={draft.targetLanguages}
							onChange={(e) =>
								patch({ targetLanguages: e.target.value })
							}
						/>
						<span className="mt-0.5 block text-[length:var(--text-mark)] text-brown/80">
							正文与符号仍在画板编辑；此处仅选语言包。
						</span>
					</label>
				) : null}
				<div>
					<dt className="text-[length:var(--text-mark)] text-brown">
						参考交期
					</dt>
					<dd className="text-ink">{extras.leadTimeLabel}</dd>
				</div>
			</fieldset>
		</div>
	);
}

export function draftFromDetail(
	itemDefaults: DesignItemParams,
	defaultLanguages: string,
): ProductParamDraft {
	return {
		quantity: itemDefaults.quantity,
		targetLanguages: defaultLanguages,
	};
}

export function draftFromPreset(
	preset: ParameterPresetRecord,
	base: DesignItemParams,
	defaultLanguages: string,
): ProductParamDraft {
	const merged: DesignItemParams = {
		...base,
		...preset.itemParams,
		quantity: preset.itemParams.quantity ?? base.quantity,
	};
	return draftFromDetail(merged, defaultLanguages);
}