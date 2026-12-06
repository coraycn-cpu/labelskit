import { useMemo } from "react";
import type { DesignItemParams, DesignItemRecord } from "../../../shared/design";
import {
	CONFIRMATION_LABELS,
	DEFAULT_PARAM_CONFIRMATIONS,
	type ItemParamConfirmations,
	withParamConfirmations,
} from "../../../shared/param-confirm";
import {
	computeCheckPlaceholder,
	recalcExpandedDimensions,
	withParamDefaults,
} from "../../../shared/item-params";
import {
	computeQuoteForItem,
	type ItemQuoteSnapshot,
} from "../../../shared/quote";
import { defaultSchemaFor } from "../../../shared/parameter-schemas";

interface ItemParamDrawerProps {
	item: DesignItemRecord;
	onChange: (patch: Partial<DesignItemParams>) => void;
	saving?: boolean;
}

export function ItemParamDrawer({ item, onChange, saving }: ItemParamDrawerProps) {
	const p = withParamDefaults(item.params);
	const schema = defaultSchemaFor(item.materialType);
	const foldOptions =
		schema.fields.find((f) => f.key === "foldMethod")?.options ?? [];
	const sewOptions =
		schema.fields.find((f) => f.key === "sewPlacement")?.options ?? [];
	const confirmed = withParamConfirmations(item.params).paramConfirmations;
	const check = useMemo(() => computeCheckPlaceholder(item.params), [item.params]);
	const quote = useMemo(
		() =>
			computeQuoteForItem(item.params, {
				id: item.id,
				materialType: item.materialType,
				name: item.name,
			}),
		[item],
	);

	function setConfirmation(key: keyof ItemParamConfirmations, value: boolean) {
		onChange({
			paramConfirmations: {
				...DEFAULT_PARAM_CONFIRMATIONS,
				...confirmed,
				[key]: value,
			},
		});
	}

	function setNumeric(
		key: keyof DesignItemParams,
		raw: string,
		min: number,
	) {
		const value = Math.max(min, Number(raw) || min);
		onChange({ [key]: value } as Partial<DesignItemParams>);
	}

	return (
		<div className="flex max-h-[calc(100vh-12rem)] flex-col gap-3 overflow-y-auto pr-1 text-[length:var(--text-mark)]">
			<div>
				<p className="font-display text-sm text-ink">{item.name}</p>
				<p className="text-brown">{item.params.templateName}</p>
			</div>

			<fieldset className="space-y-2 border-0 p-0">
				<legend className="text-brown">商品参数</legend>
				<label className="block">
					<span className="text-brown">材质</span>
					<input
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={p.material}
						onChange={(e) => onChange({ material: e.target.value })}
					/>
				</label>
				<div className="grid grid-cols-2 gap-2">
					<label className="block">
						<span className="text-brown">宽 (mm)</span>
						<input
							type="number"
							min={8}
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={p.finishedWidthMm}
							onChange={(e) =>
								setNumeric("finishedWidthMm", e.target.value, 8)
							}
						/>
					</label>
					<label className="block">
						<span className="text-brown">高 (mm)</span>
						<input
							type="number"
							min={8}
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={p.finishedHeightMm}
							onChange={(e) =>
								setNumeric("finishedHeightMm", e.target.value, 8)
							}
						/>
					</label>
				</div>
				<p className="text-brown/80">
					展开：
					{recalcExpandedDimensions(p).expandedWidthMm}×
					{recalcExpandedDimensions(p).expandedHeightMm} mm
				</p>
				<p className="text-brown/80">
					折线位置：{(p.foldLineRatio * 100).toFixed(0)}% · 车缝边偏移{" "}
					{p.sewGuideOffsetMm.toFixed(1)} mm
				</p>
				<label className="block">
					<span className="text-brown">折法</span>
					<select
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={p.foldMethod}
						onChange={(e) => {
							const foldMethod = e.target.value;
							const expanded = recalcExpandedDimensions({
								...p,
								foldMethod,
							});
							onChange({
								foldMethod,
								expandedWidthMm: expanded.expandedWidthMm,
								expandedHeightMm: expanded.expandedHeightMm,
							});
						}}
					>
						{foldOptions.map((opt) => (
							<option key={opt.value} value={opt.value}>
								{opt.label}
							</option>
						))}
					</select>
				</label>
				<label className="block">
					<span className="text-brown">工艺</span>
					<input
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={p.process}
						onChange={(e) => onChange({ process: e.target.value })}
					/>
				</label>
				<label className="block">
					<span className="text-brown">车缝位</span>
					{sewOptions.length > 0 ? (
						<select
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={p.sewPlacement}
							onChange={(e) =>
								onChange({ sewPlacement: e.target.value })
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
							value={p.sewPlacement}
							onChange={(e) =>
								onChange({ sewPlacement: e.target.value })
							}
						/>
					)}
				</label>
				<label className="block">
					<span className="text-brown">车缝边 / 缝份</span>
					<div className="mt-0.5 grid grid-cols-2 gap-2">
						<input
							className="w-full border border-line bg-paper px-2 py-1 text-ink"
							value={p.sewEdge}
							onChange={(e) => onChange({ sewEdge: e.target.value })}
						/>
						<input
							type="number"
							min={0}
							step={0.5}
							className="w-full border border-line bg-paper px-2 py-1 text-ink"
							value={p.seamAllowanceMm}
							onChange={(e) =>
								setNumeric("seamAllowanceMm", e.target.value, 0)
							}
						/>
					</div>
				</label>
				<label className="block">
					<span className="text-brown">数量 (pcs)</span>
					<input
						type="number"
						min={p.moq}
						step={10}
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={p.quantity}
						onChange={(e) =>
							setNumeric("quantity", e.target.value, p.moq)
						}
					/>
				</label>
				<div className="grid grid-cols-2 gap-2">
					<label className="block">
						<span className="text-brown">交期起 (天)</span>
						<input
							type="number"
							min={1}
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={p.leadTimeDaysMin}
							onChange={(e) =>
								setNumeric("leadTimeDaysMin", e.target.value, 1)
							}
						/>
					</label>
					<label className="block">
						<span className="text-brown">交期止 (天)</span>
						<input
							type="number"
							min={p.leadTimeDaysMin}
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={p.leadTimeDaysMax}
							onChange={(e) =>
								setNumeric(
									"leadTimeDaysMax",
									e.target.value,
									p.leadTimeDaysMin,
								)
							}
						/>
					</label>
				</div>
				<label className="block">
					<span className="text-brown">安全区 (mm)</span>
					<input
						type="number"
						min={1}
						step={0.5}
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={p.safetyInsetMm}
						onChange={(e) =>
							setNumeric("safetyInsetMm", e.target.value, 1)
						}
					/>
				</label>
			</fieldset>

			<fieldset className="space-y-2 border-0 p-0">
				<legend className="text-brown">参数确认（锁定价门禁）</legend>
				{(Object.keys(CONFIRMATION_LABELS) as (keyof ItemParamConfirmations)[]).map(
					(key) => (
						<label key={key} className="flex items-center gap-2">
							<input
								type="checkbox"
								checked={confirmed[key]}
								onChange={(e) =>
									setConfirmation(key, e.target.checked)
								}
							/>
							<span>{CONFIRMATION_LABELS[key]}已确认</span>
						</label>
					),
				)}
			</fieldset>

			<CheckQuotePanel check={check} quote={quote} saving={saving} />
		</div>
	);
}

function CheckQuotePanel({
	check,
	quote,
	saving,
}: {
	check: ReturnType<typeof computeCheckPlaceholder>;
	quote: ItemQuoteSnapshot;
	saving?: boolean;
}) {
	const statusClass =
		check.status === "ok"
			? "border-moss/50 bg-moss/10 text-moss"
			: check.status === "warn"
				? "border-ochre/60 bg-ai/40 text-brown"
				: "border-brick/50 bg-brick/10 text-brick";

	return (
		<div className="space-y-2 border-t border-line pt-3">
			<p className="text-brown">
				生产检查 {saving ? "· 保存中…" : "· 已同步画布"}
			</p>
			<ul
				className={`rounded-[var(--radius-sm)] border px-2 py-2 ${statusClass}`}
			>
				{check.messages.map((m) => (
					<li key={m}>{m}</li>
				))}
			</ul>
			<p className="text-brown">物料报价（随参数刷新）</p>
			<div className="rounded-[var(--radius-sm)] border border-line bg-linen px-2 py-2 text-ink">
				<p className="font-display text-base">{quote.unitLabel}</p>
				<p>{quote.lineLabel}</p>
				<p className="text-brown">{quote.note}</p>
			</div>
		</div>
	);
}