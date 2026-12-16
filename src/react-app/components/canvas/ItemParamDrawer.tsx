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
	withParamDefaults,
} from "../../../shared/item-params";
import { customerProductionFormSchemaFor } from "../../../shared/parameter-schemas";

interface ItemParamDrawerProps {
	item: DesignItemRecord;
	onChange: (patch: Partial<DesignItemParams>) => void;
	saving?: boolean;
}

/** 右侧生产参数：只留必须表单 + 确认门禁 + 精简检查；画布已改项不再回显。 */
export function ItemParamDrawer({ item, onChange, saving }: ItemParamDrawerProps) {
	const p = withParamDefaults(item.params);
	const formSchema = customerProductionFormSchemaFor(item.materialType);
	const confirmed = withParamConfirmations(item.params).paramConfirmations;
	const check = useMemo(
		() => computeCheckPlaceholder(item.params),
		[item.params],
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
						onChange={(e) =>
							onChange({ [key]: e.target.value } as Partial<DesignItemParams>)
						}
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

	const statusClass =
		check.status === "ok"
			? "border-moss/50 bg-moss/10 text-moss"
			: check.status === "warn"
				? "border-ochre/60 bg-ai/40 text-brown"
				: "border-brick/50 bg-brick/10 text-brick";

	return (
		<div className="flex max-h-[calc(100vh-12rem)] flex-col gap-3 overflow-y-auto pr-1 text-[length:var(--text-mark)]">
			<p className="text-brown">
				{item.name}
				{saving ? " · 保存中…" : ""}
			</p>

			<fieldset className="space-y-2 border-0 p-0">
				<legend className="text-brown">必须表单</legend>
				{formSchema.fields.map((field) => renderFormField(field))}
			</fieldset>

			<fieldset className="space-y-2 border-0 p-0">
				<legend className="text-brown">参数确认</legend>
				{(
					Object.keys(CONFIRMATION_LABELS) as (keyof ItemParamConfirmations)[]
				).map((key) => (
					<label key={key} className="flex items-center gap-2">
						<input
							type="checkbox"
							checked={confirmed[key]}
							onChange={(e) => setConfirmation(key, e.target.checked)}
						/>
						<span>{CONFIRMATION_LABELS[key]}已确认</span>
					</label>
				))}
			</fieldset>

			<ul
				className={`rounded-[var(--radius-sm)] border px-2 py-2 ${statusClass}`}
				aria-label="生产检查"
			>
				{check.messages.map((m) => (
					<li key={m}>{m}</li>
				))}
			</ul>
		</div>
	);
}
