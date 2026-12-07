import type { MaterialType } from "../../../shared/catalog";
import type { ItemContent } from "../../../shared/item-content";
import { CARE_SYMBOL_LABELS } from "../../../shared/item-content";
import {
	resolveFontOption,
	resolveTextStyle,
	type TextStyle,
	type TextStyleField,
} from "../../../shared/text-styles";
import { UploadSourcePanel } from "../UploadSourcePanel";
import { ParamImagesPanel } from "./ParamImagesPanel";
import { TextStyleControls } from "./TextStyleControls";
import type { ProductTypeSpec } from "../../../shared/product-types";

const CARE_OPTIONS = Object.keys(CARE_SYMBOL_LABELS);

interface ItemContentDrawerProps {
	materialType: MaterialType;
	content: ItemContent;
	productSpec?: ProductTypeSpec;
	onChange: (patch: Partial<ItemContent>) => void;
	saving?: boolean;
	projectId?: string;
	itemId?: string;
	onUploadFlowComplete?: () => void;
}

function FieldWithStyle({
	field,
	label,
	content,
	onChange,
	multiline = false,
}: {
	field: TextStyleField;
	label: string;
	content: ItemContent;
	onChange: (patch: Partial<ItemContent>) => void;
	multiline?: boolean;
}) {
	const value = content[field];
	const style = resolveTextStyle(
		content.textStyles,
		content.companyPresetContent?.textStyles,
		field,
	);
	const previewCss = {
		fontFamily: resolveFontOption(style.fontFamily).cssFamily,
		fontWeight: style.bold ? 700 : 400,
		color: style.color,
	} as const;

	function patchStyle(patch: TextStyle) {
		onChange({
			textStyles: {
				[field]: patch,
			},
		});
	}

	return (
		<div className="space-y-1.5 border-b border-line/70 pb-2">
			<label className="block">
				<span className="text-brown">{label}</span>
				{multiline ? (
					<textarea
						rows={3}
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						style={previewCss}
						value={typeof value === "string" ? value : ""}
						onChange={(e) => onChange({ [field]: e.target.value })}
					/>
				) : (
					<input
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						style={previewCss}
						value={typeof value === "string" ? value : ""}
						onChange={(e) => onChange({ [field]: e.target.value })}
					/>
				)}
			</label>
			<TextStyleControls
				field={field}
				style={style}
				onChange={patchStyle}
				compact
			/>
		</div>
	);
}

export function ItemContentDrawer({
	materialType,
	content,
	productSpec,
	onChange,
	saving,
	projectId,
	itemId,
	onUploadFlowComplete,
}: ItemContentDrawerProps) {
	const showCare = materialType === "care_label";
	const showComposition = materialType === "care_label";
	const showSize = materialType === "care_label" || materialType === "size_label";

	return (
		<div className="flex flex-col gap-3 text-[length:var(--text-mark)]">
			<p className="text-brown">
				优先在画板点选文字改样式；此处为补充编辑 {saving ? "· 保存中…" : ""}
			</p>

			<FieldWithStyle
				field="logoText"
				label="Logo 文字 / 占位"
				content={content}
				onChange={onChange}
			/>
			<FieldWithStyle
				field="logoNote"
				label="Logo 备注"
				content={content}
				onChange={onChange}
			/>
			{materialType !== "size_label" ? (
				<FieldWithStyle
					field="brandName"
					label="品牌名"
					content={content}
					onChange={onChange}
				/>
			) : null}
			{showComposition ? (
				<FieldWithStyle
					field="composition"
					label="成分"
					content={content}
					onChange={onChange}
					multiline
				/>
			) : null}
			{showSize ? (
				<FieldWithStyle
					field="sizeLabel"
					label="尺码 / 尺码标文字"
					content={content}
					onChange={onChange}
				/>
			) : null}
			<label className="block">
				<span className="text-brown">语言（逗号分隔）</span>
				<input
					className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
					value={content.languages.join(", ")}
					onChange={(e) =>
						onChange({
							languages: e.target.value
								.split(/[,，]/)
								.map((s) => s.trim())
								.filter(Boolean),
						})
					}
				/>
			</label>
			{showCare ? (
				<fieldset className="space-y-1 border-0 p-0">
					<legend className="text-brown">护理符号</legend>
					{CARE_OPTIONS.map((key) => {
						const checked = content.careSymbols.includes(key);
						return (
							<label
								key={key}
								className="flex items-center gap-2 text-ink"
							>
								<input
									type="checkbox"
									checked={checked}
									onChange={() => {
										const next = checked
											? content.careSymbols.filter((s) => s !== key)
											: [...content.careSymbols, key];
										onChange({ careSymbols: next });
									}}
								/>
								{CARE_SYMBOL_LABELS[key]}
							</label>
						);
					})}
				</fieldset>
			) : null}

			{materialType === "hangtag" ? (
				<p className="rounded-[var(--radius-sm)] border border-ochre/40 bg-ai/30 px-2 py-1.5 text-brown">
					吊牌为 MVP 占位：可填品牌与 Logo 文案；完整吊牌工艺在后续版本开放。
				</p>
			) : null}

			{projectId && itemId && onUploadFlowComplete && productSpec ? (
				<ParamImagesPanel
					projectId={projectId}
					itemId={itemId}
					content={content}
					params={productSpec.params}
					onUpdated={onUploadFlowComplete}
				/>
			) : null}

			{projectId && itemId && onUploadFlowComplete ? (
				<UploadSourcePanel
					projectId={projectId}
					itemId={itemId}
					content={content}
					onUpdated={onUploadFlowComplete}
				/>
			) : null}
		</div>
	);
}
