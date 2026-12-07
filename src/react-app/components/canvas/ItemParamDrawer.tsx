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
import { formOnlySchemaFor, defaultSchemaFor } from "../../../shared/parameter-schemas";

interface ItemParamDrawerProps {
	item: DesignItemRecord;
	onChange: (patch: Partial<DesignItemParams>) => void;
	saving?: boolean;
}

export function ItemParamDrawer({ item, onChange, saving }: ItemParamDrawerProps) {
	const p = withParamDefaults(item.params);
	const formSchema = formOnlySchemaFor(item.materialType);
	const canvasSchema = defaultSchemaFor(item.materialType);
	const foldOptions =
		canvasSchema.fields.find((f) => f.key === "foldMethod")?.options ?? [];
	const confirmed = withParamConfirmations(item.params).paramConfirmations;
	const expanded = useMemo(() => recalcExpandedDimensions(p), [p]);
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

	function renderFormField(field: (typeof formSchema.fields)[number]) {
		const key = field.key as keyof DesignItemParams;
		if (field.type === "select" && field.options?.length) {
			return (
				<label key={field.key} className="block">
					<span className="text-brown">{field.label}</span>
					<select
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={String(p[key] ?? "")}
						disabled={key === "process"}
						onChange={(e) => onChange({ [key]: e.target.value } as Partial<DesignItemParams>)}
					>
						{field.options.map((opt) => (
							<option key={opt.value} value={opt.value}>
								{opt.label}
							</option>
						))}
					</select>
				</label>
			);
		}
		if (field.type === "number") {
			const min = field.min ?? 0;
			return (
				<label key={field.key} className="block">
					<span className="text-brown">{field.label}</span>
					<input
						type="number"
						min={min}
						max={field.max}
						step={key === "quantity" ? 10 : 1}
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={Number(p[key] ?? min)}
						onChange={(e) => setNumeric(key, e.target.value, min)}
					/>
				</label>
			);
		}
		return (
			<label key={field.key} className="block">
				<span className="text-brown">{field.label}</span>
				<input
					className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
					value={String(p[key] ?? "")}
					readOnly={key === "process"}
					onChange={(e) =>
						onChange({ [key]: e.target.value } as Partial<DesignItemParams>)
					}
				/>
			</label>
		);
	}

	return (
		<div className="flex max-h-[calc(100vh-12rem)] flex-col gap-3 overflow-y-auto pr-1 text-[length:var(--text-mark)]">
			<div>
				<p className="font-display text-sm text-ink">{item.name}</p>
				<p className="text-brown">{item.params.templateName}</p>
			</div>

			<fieldset className="space-y-2 border-0 p-0">
				<legend className="text-brown">画布同步（在画板改）</legend>
				<p className="text-brown/80">
					材质、尺寸、折法、车缝位、安全区、文字与符号等请在画板调整；此处只读回显。
				</p>
				<dl className="grid grid-cols-2 gap-x-2 gap-y-1 rounded-[var(--radius-sm)] border border-line bg-linen/50 px-2 py-2 text-ink">
					<div>
						<dt className="text-brown">材质</dt>
						<dd>{p.material}</dd>
					</div>
					<div>
						<dt className="text-brown">折法</dt>
						<dd>
							{foldOptions.find((o) => o.value === p.foldMethod)?.label ??
								p.foldMethod}
						</dd>
					</div>
					<div>
						<dt className="text-brown">成品尺寸</dt>
						<dd>
							{p.finishedWidthMm}×{p.finishedHeightMm} mm
						</dd>
					</div>
					<div>
						<dt className="text-brown">展开</dt>
						<dd>
							{expanded.expandedWidthMm}×{expanded.expandedHeightMm} mm
						</dd>
					</div>
					<div className="col-span-2">
						<dt className="text-brown">车缝位</dt>
						<dd>{p.sewPlacement}</dd>
					</div>
					<div>
						<dt className="text-brown">缝份</dt>
						<dd>{p.seamAllowanceMm} mm</dd>
					</div>
					<div>
						<dt className="text-brown">安全区</dt>
						<dd>{p.safetyInsetMm} mm</dd>
					</div>
				</dl>
			</fieldset>

			<fieldset className="space-y-2 border-0 p-0">
				<legend className="text-brown">必须表单</legend>
				{formSchema.fields.map((field) => renderFormField(field))}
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