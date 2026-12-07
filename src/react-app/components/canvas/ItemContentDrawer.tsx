import type { MaterialType } from "../../../shared/catalog";
import type { ItemContent } from "../../../shared/item-content";
import { UploadSourcePanel } from "../UploadSourcePanel";
import { ParamImagesPanel } from "./ParamImagesPanel";
import type { ProductTypeSpec } from "../../../shared/product-types";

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

/** 右侧仅保留文案补充与上传；字体/字号/加粗/颜色、符号等在画布就地改。 */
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
	const showComposition = materialType === "care_label";
	const showSize = materialType === "care_label" || materialType === "size_label";

	return (
		<div className="flex flex-col gap-3 text-[length:var(--text-mark)]">
			<p className="text-brown">
				字体/字号/加粗/颜色、尺寸、材质请在画布点选后就地改；此处只补文案与上传
				{saving ? " · 保存中…" : ""}
			</p>

			<section className="space-y-2">
				<p className="font-medium text-ink">文案补充</p>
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
				{materialType !== "size_label" ? (
					<label className="block">
						<span className="text-brown">品牌名</span>
						<input
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={content.brandName}
							onChange={(e) =>
								onChange({ brandName: e.target.value })
							}
						/>
					</label>
				) : null}
				{showComposition ? (
					<label className="block">
						<span className="text-brown">成分</span>
						<textarea
							rows={3}
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={content.composition}
							onChange={(e) =>
								onChange({ composition: e.target.value })
							}
						/>
					</label>
				) : null}
				{showSize ? (
					<label className="block">
						<span className="text-brown">尺码 / 尺码标文字</span>
						<input
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={content.sizeLabel}
							onChange={(e) =>
								onChange({ sizeLabel: e.target.value })
							}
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
				<p className="text-brown/80">
					护理符号请在画布标签内点选；样式在点选文字后用画布工具条调整。
				</p>
			</section>

			{materialType === "hangtag" ? (
				<p className="rounded-[var(--radius-sm)] border border-ochre/40 bg-ai/30 px-2 py-1.5 text-brown">
					吊牌为 MVP 占位：可填品牌与 Logo 文案；完整吊牌工艺在后续版本开放。
				</p>
			) : null}

			<section className="space-y-2 border-t border-line pt-3">
				<p className="font-medium text-ink">上传</p>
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
			</section>
		</div>
	);
}
