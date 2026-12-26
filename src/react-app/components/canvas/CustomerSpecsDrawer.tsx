import { useMemo } from "react";
import { Link } from "react-router-dom";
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
import {
	deriveEditableRegionMm,
	editableRegionSizeHint,
} from "../../../shared/canvas-editable-region";
import {
	FIX_METHOD_LABELS,
	WOVEN_FOLD_LABELS,
} from "../../../shared/woven-taxonomy";

interface CustomerSpecsDrawerProps {
	item: DesignItemRecord;
	onChange: (patch: Partial<DesignItemParams>) => void;
	saving?: boolean;
}

/** 右侧「规格」：四轴、交期与工厂参数只读；数量与客户确认可编辑。 */
export function CustomerSpecsDrawer({
	item,
	onChange,
	saving,
}: CustomerSpecsDrawerProps) {
	const p = withParamDefaults(item.params);
	const formSchema = customerProductionFormSchemaFor(item.materialType);
	const confirmed = withParamConfirmations(item.params).paramConfirmations;
	const check = useMemo(
		() => computeCheckPlaceholder(item.params),
		[item.params],
	);
	const region = useMemo(
		() => deriveEditableRegionMm(item.materialType, item.params),
		[item.materialType, item.params],
	);
	const tax = p.wovenTaxonomy;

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

	const statusClass =
		check.status === "ok"
			? "border-moss/50 bg-moss/10 text-moss"
			: check.status === "warn"
				? "border-ochre/60 bg-ai/40 text-brown"
				: "border-brick/50 bg-brick/10 text-brick";

	return (
		<div className="flex max-h-[calc(100vh-12rem)] flex-col gap-3 overflow-y-auto pr-1 text-[length:var(--text-mark)]">
			<p className="text-brown">
				{item.params.templateName || item.name}
				{saving ? " · 保存中…" : ""}
			</p>

			<section className="space-y-1.5 rounded-[var(--radius-sm)] border border-line bg-linen/50 px-2 py-2">
				<p className="font-medium text-ink">空白标规格（只读）</p>
				{p.wovenSpecSummary ? (
					<p className="text-ink">{p.wovenSpecSummary}</p>
				) : null}
				<dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-brown">
					{tax ? (
						<>
							<dt>折叠</dt>
							<dd className="text-ink">
								{WOVEN_FOLD_LABELS[tax.wovenFoldMethod]}
							</dd>
							<dt>固定</dt>
							<dd className="text-ink">
								{FIX_METHOD_LABELS[tax.fixMethod]}
							</dd>
						</>
					) : null}
					<dt>成品</dt>
					<dd className="text-ink">
						{p.finishedWidthMm}×{p.finishedHeightMm} mm
					</dd>
					<dt>材质</dt>
					<dd className="text-ink">{p.material || "—"}</dd>
					<dt>车缝位置</dt>
					<dd className="text-ink">{p.sewPlacement || "—"}</dd>
					{(p.foldBackMm ?? 0) > 0 ? (
						<>
							<dt>折位余量 (Fold Back)</dt>
							<dd className="text-ink">{p.foldBackMm} mm / 侧</dd>
						</>
					) : null}
					{(p.sizePipMm ?? 0) > 0 ? (
						<>
							<dt>码标可见高 (Size Pip)</dt>
							<dd className="text-ink">{p.sizePipMm} mm</dd>
						</>
					) : null}
				</dl>
				<p className="text-[length:var(--text-meta)] text-brown/80">
					由空白标设定，如需更换请返回{" "}
					<Link to="/styles" className="text-brown underline hover:text-ink">
						样式库
					</Link>{" "}
					另选空白标。
				</p>
			</section>

			<section className="space-y-1 rounded-[var(--radius-sm)] border border-ochre/50 bg-ochre/10 px-2 py-1.5">
				<p className="font-medium text-ink">可编辑区</p>
				<p className="tabular-nums text-ink">
					{region.width.toFixed(1)}×{region.height.toFixed(1)} mm
					<span className="text-brown">
						{" "}
						· 起点 ({region.left.toFixed(1)}, {region.top.toFixed(1)}) mm
					</span>
				</p>
				<p className="text-[length:var(--text-meta)] text-brown/90">
					{editableRegionSizeHint()}
				</p>
			</section>

			<fieldset className="space-y-2 border-0 p-0">
				<legend className="text-brown">数量与交期</legend>
				{formSchema.fields
					.filter((field) => field.key === "quantity" && field.type === "number")
					.map((field) => {
						const min = Math.max(1, p.moq, field.min ?? 1);
						return (
							<label key={field.key} className="block">
								<span className="text-brown">{field.label}</span>
								<input
									type="number"
									min={min}
									max={field.max}
									step={10}
									className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
									value={Number(p.quantity ?? min)}
									onChange={(e) =>
										setNumeric("quantity", e.target.value, min)
									}
								/>
								<span className="mt-0.5 block text-[11px] text-brown/80">
									起订量 {p.moq} pcs
								</span>
							</label>
						);
					})}
				<div
					data-specs-leadtime-readonly=""
					className="rounded-[var(--radius-sm)] border border-line bg-linen/40 px-2 py-1.5 text-brown"
				>
					参考交期：
					<span className="font-medium tabular-nums text-ink">
						{p.leadTimeDaysMin}–{p.leadTimeDaysMax} 天
					</span>
					<span className="block text-[11px] text-brown/80">
						实际交期以大货排产为准
					</span>
				</div>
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