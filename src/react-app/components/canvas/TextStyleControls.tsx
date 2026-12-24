import type { TextStyle, TextStyleField } from "../../../shared/text-styles";
import {
	LABEL_FONT_CATALOG,
	TEXT_COLOR_SWATCHES,
	TEXT_STYLE_FIELD_LABELS,
} from "../../../shared/text-styles";

interface TextStyleControlsProps {
	field?: TextStyleField;
	fieldLabel?: string;
	style: Required<TextStyle>;
	/** 仅写入客户侧 textStyles[field] 或 textSlotStyles[slotId] 增量 */
	onChange: (patch: TextStyle) => void;
	compact?: boolean;
	showFieldLabel?: boolean;
}

export function TextStyleControls({
	field,
	fieldLabel,
	style,
	onChange,
	compact = false,
	showFieldLabel = false,
}: TextStyleControlsProps) {
	const resolvedLabel =
		fieldLabel ?? (field ? TEXT_STYLE_FIELD_LABELS[field] : "文字");
	const rowClass = compact
		? "flex flex-nowrap items-center gap-2 whitespace-nowrap text-[11px] text-brown"
		: "flex flex-wrap items-end gap-1.5 text-[10px] text-brown";
	return (
		<div
			className={rowClass}
			onClick={(e) => e.stopPropagation()}
			onPointerDown={(e) => e.stopPropagation()}
		>
			{showFieldLabel ? (
				<span
					className={
						compact
							? "shrink-0 font-medium text-ink"
							: "w-full text-brown/80"
					}
				>
					{resolvedLabel} · 文字样式
				</span>
			) : null}
			<label
				className={
					compact
						? "flex shrink-0 items-center gap-1"
						: "flex min-w-[7rem] flex-1 flex-col gap-0.5"
				}
			>
				<span>字体</span>
				<select
					className="border border-line bg-linen px-1 py-0.5 text-ink"
					value={style.fontFamily}
					onChange={(e) => onChange({ fontFamily: e.target.value })}
					style={{ fontFamily: LABEL_FONT_CATALOG.find((f) => f.id === style.fontFamily)?.cssFamily }}
				>
					{LABEL_FONT_CATALOG.map((f) => (
						<option key={f.id} value={f.id} style={{ fontFamily: f.cssFamily }}>
							{f.label}
						</option>
					))}
				</select>
			</label>
			<label
				className={
					compact
						? "flex shrink-0 items-center gap-1"
						: "flex w-[4.5rem] flex-col gap-0.5"
				}
			>
				<span>字号 mm</span>
				<input
					type="number"
					min={0.8}
					max={12}
					step={0.1}
					className={`${compact ? "w-14" : ""} border border-line bg-linen px-1 py-0.5 text-ink`}
					value={Number(style.fontSizeMm.toFixed(1))}
					onChange={(e) => {
						const n = Number(e.target.value);
						if (!Number.isFinite(n)) return;
						onChange({
							fontSizeMm: Math.min(12, Math.max(0.8, n)),
						});
					}}
				/>
			</label>
			<button
				type="button"
				title="加粗"
				aria-pressed={style.bold}
				className={`min-w-[1.75rem] border px-1 py-0.5 font-bold ${
					style.bold
						? "border-brick bg-brick/15 text-ink"
						: "border-line bg-linen text-brown"
				}`}
				onClick={() => onChange({ bold: !style.bold })}
			>
				B
			</button>
			<div
				className={
					compact
						? "flex shrink-0 flex-nowrap items-center gap-1"
						: "flex flex-wrap items-center gap-0.5"
				}
			>
				<span className="sr-only">颜色</span>
				{TEXT_COLOR_SWATCHES.map((s) => (
					<button
						key={s.value}
						type="button"
						title={s.label}
						className={`h-4 w-4 rounded-sm border ${
							style.color.toLowerCase() === s.value.toLowerCase()
								? "border-brick ring-1 ring-brick"
								: "border-line"
						}`}
						style={{ backgroundColor: s.value }}
						onClick={() => onChange({ color: s.value })}
					/>
				))}
				<input
					type="color"
					aria-label="自定义颜色"
					className="h-4 w-6 cursor-pointer border border-line bg-transparent p-0"
					value={/^#[0-9A-Fa-f]{6}$/.test(style.color) ? style.color : "#252422"}
					onChange={(e) => onChange({ color: e.target.value })}
				/>
			</div>
		</div>
	);
}
