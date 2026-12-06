import type { ItemContent } from "../../../shared/item-content";
import { CARE_SYMBOL_LABELS } from "../../../shared/item-content";
import { UploadSourcePanel } from "../UploadSourcePanel";

const CARE_OPTIONS = Object.keys(CARE_SYMBOL_LABELS);

interface ItemContentDrawerProps {
	content: ItemContent;
	onChange: (patch: Partial<ItemContent>) => void;
	saving?: boolean;
	projectId?: string;
	itemId?: string;
	onUploadFlowComplete?: () => void;
}

export function ItemContentDrawer({
	content,
	onChange,
	saving,
	projectId,
	itemId,
	onUploadFlowComplete,
}: ItemContentDrawerProps) {
	return (
		<div className="flex flex-col gap-3 text-[length:var(--text-mark)]">
			<p className="text-brown">
				内容编辑 {saving ? "· 保存中…" : ""}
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
			<label className="block">
				<span className="text-brown">成分</span>
				<textarea
					rows={3}
					className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
					value={content.composition}
					onChange={(e) => onChange({ composition: e.target.value })}
				/>
			</label>
			<label className="block">
				<span className="text-brown">尺码 / 尺码标文字</span>
				<input
					className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
					value={content.sizeLabel}
					onChange={(e) => onChange({ sizeLabel: e.target.value })}
				/>
			</label>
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
										? content.careSymbols.filter(
												(s) => s !== key,
											)
										: [...content.careSymbols, key];
									onChange({ careSymbols: next });
								}}
							/>
							{CARE_SYMBOL_LABELS[key]}
						</label>
					);
				})}
			</fieldset>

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