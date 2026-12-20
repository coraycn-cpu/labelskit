import type { ProductTemplateRecord } from "../../../shared/template-admin";
import { resolveBlankLabelFacePreview } from "../../../shared/blank-label-face-preview";
import { LabelFacePreviewDisplay } from "../LabelFacePreviewDisplay";

interface BlankLabelDesignPreviewProps {
	template: ProductTemplateRecord;
}

/** 后台预览设计稿：标面内容（非规格线稿）。 */
export function BlankLabelDesignPreview({ template }: BlankLabelDesignPreviewProps) {
	const face = resolveBlankLabelFacePreview(
		template.materialType,
		template.preview?.brandMark ?? template.name,
		template.sewingSpec,
		template.preview,
	);
	const spec = template.sewingSpec;
	const widthMm = Math.max(1, spec?.finishedWidthMm || 40);
	const heightMm = Math.max(1, spec?.finishedHeightMm || 50);
	const scale = Math.min(200 / widthMm, 160 / heightMm, 8);
	const w = widthMm * scale;
	const h = heightMm * scale;

	return (
		<div
			className="sm:col-span-2 space-y-2 rounded-[var(--radius-sm)] border border-line bg-linen/30 p-3"
			data-blank-design-preview=""
			data-material-type={template.materialType}
		>
			<p className="font-display text-sm text-ink">预览设计稿</p>
			<p className="text-[length:var(--text-mark)] text-brown">
				展示客户尚未改内容时的标面文案与护理符号；规格线稿见上方，样片照片见实物案例栏。
			</p>
			<div className="flex justify-center py-2">
				<div
					className="flex items-center justify-center border-2 border-brown/70 bg-paper px-2 py-2 shadow-sm"
					style={{ width: w, minHeight: h }}
				>
					<LabelFacePreviewDisplay
						materialType={template.materialType}
						face={face}
						dense={template.materialType === "single_end_care_label"}
					/>
				</div>
			</div>
		</div>
	);
}