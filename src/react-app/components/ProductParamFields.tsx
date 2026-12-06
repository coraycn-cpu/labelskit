import type { DesignItemParams } from "../../shared/design";
import type {
	ParameterPresetRecord,
	ParameterSchemaRecord,
} from "../../shared/template-admin";

export interface ProductParamDraft {
	quantity: number;
	material: string;
	foldMethod: string;
	process: string;
	sewPlacement: string;
	targetLanguages: string;
}

interface ProductParamFieldsProps {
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

function fieldOptions(
	schema: ParameterSchemaRecord | null | undefined,
	key: string,
	fallback: { value: string; label: string }[],
): { value: string; label: string }[] {
	const hit = schema?.fields.find((f) => f.key === key);
	if (hit?.type === "select" && hit.options?.length) return hit.options;
	return fallback;
}

export function ProductParamFields({
	itemDefaults,
	extras,
	draft,
	onChange,
	parameterSchema,
}: ProductParamFieldsProps) {
	function patch(partial: Partial<ProductParamDraft>) {
		onChange({ ...draft, ...partial });
	}

	const foldOptions = fieldOptions(parameterSchema, "foldMethod", [
		{ value: "中折", label: "中折" },
		{ value: "对折", label: "对折" },
		{ value: "平标", label: "平标" },
		{ value: "无折", label: "无折" },
	]);
	const sewOptions = fieldOptions(parameterSchema, "sewPlacement", []);

	return (
		<dl className="grid gap-2 text-[length:var(--text-body)] sm:grid-cols-2">
			<div>
				<dt className="text-[length:var(--text-mark)] text-brown">材质</dt>
				<dd>
					<input
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={draft.material}
						onChange={(e) => patch({ material: e.target.value })}
					/>
				</dd>
			</div>
			<div>
				<dt className="text-[length:var(--text-mark)] text-brown">成品尺寸</dt>
				<dd className="text-ink">
					{itemDefaults.finishedWidthMm} × {itemDefaults.finishedHeightMm} mm
				</dd>
			</div>
			<div>
				<dt className="text-[length:var(--text-mark)] text-brown">展开尺寸</dt>
				<dd className="text-ink">{extras.expandedSizeLabel}</dd>
			</div>
			<div>
				<dt className="text-[length:var(--text-mark)] text-brown">折法</dt>
				<dd>
					<select
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={draft.foldMethod}
						onChange={(e) => patch({ foldMethod: e.target.value })}
					>
						{foldOptions.map((opt) => (
							<option key={opt.value} value={opt.value}>
								{opt.label}
							</option>
						))}
					</select>
				</dd>
			</div>
			<div>
				<dt className="text-[length:var(--text-mark)] text-brown">工艺</dt>
				<dd>
					<input
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={draft.process}
						onChange={(e) => patch({ process: e.target.value })}
					/>
				</dd>
			</div>
			<div>
				<dt className="text-[length:var(--text-mark)] text-brown">默认语言</dt>
				<dd>
					<input
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={draft.targetLanguages}
						onChange={(e) =>
							patch({ targetLanguages: e.target.value })
						}
					/>
				</dd>
			</div>
			<div className="sm:col-span-2">
				<dt className="text-[length:var(--text-mark)] text-brown">车缝位</dt>
				<dd>
					{sewOptions.length > 0 ? (
						<select
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={draft.sewPlacement}
							onChange={(e) =>
								patch({ sewPlacement: e.target.value })
							}
						>
							{sewOptions.map((opt) => (
								<option key={opt.value} value={opt.value}>
									{opt.label}
								</option>
							))}
						</select>
					) : (
						<input
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={draft.sewPlacement}
							onChange={(e) =>
								patch({ sewPlacement: e.target.value })
							}
						/>
					)}
				</dd>
			</div>
			<div>
				<dt className="text-[length:var(--text-mark)] text-brown">车缝边</dt>
				<dd className="text-ink">{itemDefaults.sewEdge}</dd>
			</div>
			<div>
				<dt className="text-[length:var(--text-mark)] text-brown">缝份</dt>
				<dd className="text-ink">{itemDefaults.seamAllowanceMm} mm</dd>
			</div>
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
			<div>
				<dt className="text-[length:var(--text-mark)] text-brown">
					参考交期
				</dt>
				<dd className="text-ink">{extras.leadTimeLabel}</dd>
			</div>
		</dl>
	);
}

export function draftFromDetail(
	itemDefaults: DesignItemParams,
	defaultLanguages: string,
): ProductParamDraft {
	return {
		quantity: itemDefaults.quantity,
		material: itemDefaults.material,
		foldMethod: itemDefaults.foldMethod,
		process: itemDefaults.process,
		sewPlacement: itemDefaults.sewPlacement,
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
		material:
			preset.displayMaterial ??
			preset.itemParams.material ??
			base.material,
		foldMethod: preset.itemParams.foldMethod ?? base.foldMethod,
		sewPlacement: preset.itemParams.sewPlacement ?? base.sewPlacement,
		process: preset.itemParams.process ?? base.process,
	};
	return draftFromDetail(merged, defaultLanguages);
}