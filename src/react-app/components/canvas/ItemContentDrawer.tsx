import type { MaterialType } from "../../../shared/catalog";
import type { ItemContent } from "../../../shared/item-content";
import { CARE_SYMBOL_LABELS } from "../../../shared/item-content";
import { UploadSourcePanel } from "../UploadSourcePanel";
import { ParamImagesPanel } from "./ParamImagesPanel";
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
				补充编辑（优先在画板点击标签改字/符号） {saving ? "· 保存中…" : ""}
			</p>

			<label className="block">
				<span className="text-brown">Logo 文字 / 占位</span>
				<input
					className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
					value={content.logoText}
					onChange={(e) => onChange({ logoText: e.target.value })}
				/>
			</label>
			<label className="block">
				<span className="text-brown">Logo 备注</span>
				<input
					className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
					value={content.logoNote}
					onChange={(e) => onChange({ logoNote: e.target.value })}
				/>
			</label>
			<label className="block">
				<span className="text-brown">品牌名</span>
				<input
					className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
					value={content.brandName}
					onChange={(e) => onChange({ brandName: e.target.value })}
				/>
			</label>
			{showComposition ? (
				<label className="block">
					<span className="text-brown">成分</span>
					<textarea
						rows={3}
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={content.composition}
						onChange={(e) => onChange({ composition: e.target.value })}
					/>
				</label>
			) : null}
			{showSize ? (
				<label className="block">
					<span className="text-brown">尺码 / 尺码标文字</span>
					<input
						className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={content.sizeLabel}
						onChange={(e) => onChange({ sizeLabel: e.target.value })}
					/>
				</label>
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