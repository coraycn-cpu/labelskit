import { Link } from "react-router-dom";
import type { MaterialType } from "../../shared/catalog";
import {
	formatMoq,
	formatReferencePrice,
	type StyleCard as StyleCardData,
} from "../lib/catalog-api";
import { SwatchPreview } from "./SwatchPreview";

function customerEditHint(materialType: MaterialType): string {
	switch (materialType) {
		case "single_end_care_label":
			return "可改：面料成分、洗涤符号、护理文案、底色";
		case "single_end_size_label":
			return "可改：尺码文字、字体样式、底色配色";
		default:
			return "可改：品牌文字 / Logo 图、副标、底色配色";
	}
}

interface StyleCardProps {
	style: StyleCardData;
	materialLabel: string;
	styleLabels: Record<string, string>;
	materialLabels: Record<string, string>;
	materialTextureUrl?: string;
}

export function StyleCard({
	style,
	materialLabel,
	styleLabels,
	materialLabels,
	materialTextureUrl,
}: StyleCardProps) {
	return (
		<article className="flex flex-col rounded-[var(--radius-sm)] border border-line bg-paper">
			<SwatchPreview
				preview={style.preview}
				face={style.facePreview}
				kind={style.materialType}
				badge={style.isPlaceholder ? "吊牌 · 占位" : materialLabel}
				materialTextureUrl={materialTextureUrl}
				fixMethod={style.wovenTaxonomy?.fixMethod}
				sizeLabel={style.defaultSize}
			/>
			<div className="flex flex-1 flex-col gap-2 p-4">
				<div className="flex flex-wrap items-center gap-1.5">
					{style.styleTags.map((tag) => (
						<span
							key={tag}
							className="rounded-[var(--radius-sm)] border border-line px-1.5 py-0.5 text-[length:var(--text-mark)] text-brown"
						>
							{styleLabels[tag] ?? tag}
						</span>
					))}
					{style.supportsSuite ? (
						<span className="rounded-[var(--radius-sm)] border border-moss/40 bg-moss/10 px-1.5 py-0.5 text-[length:var(--text-mark)] text-moss">
							支持套装
						</span>
					) : null}
					{style.isPlaceholder ? (
						<span className="rounded-[var(--radius-sm)] border border-ochre/50 bg-ochre/10 px-1.5 py-0.5 text-[length:var(--text-mark)] text-brown">
							待开放
						</span>
					) : null}
				</div>

				<h3 className="font-display text-[length:var(--text-module)] leading-snug">
					{style.name}
				</h3>

				<dl className="space-y-1 text-[length:var(--text-meta)] text-brown">
					<div className="flex flex-wrap gap-x-2">
						<dt className="sr-only">材质与尺寸</dt>
						<dd>
							{style.defaultMaterial} · {style.defaultSize}
						</dd>
					</div>
					<div className="flex items-center gap-1.5 text-[length:var(--text-mark)] text-brown/85">
						<span
							className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-brick"
							aria-hidden="true"
						/>
						<dt className="sr-only">折法与车缝位</dt>
						<dd>
							{style.defaultFold} · {style.defaultSewPlacement}
						</dd>
					</div>
				</dl>
				<p className="border-t border-dashed border-line pt-2 text-[length:var(--text-mark)] text-brown/85">
					{customerEditHint(style.materialType)}
				</p>

				{style.supportsSuite &&
				style.suiteMaterials &&
				style.suiteMaterials.length > 0 ? (
					<p className="border-t border-dashed border-line pt-2 text-[length:var(--text-mark)] text-brown/80">
						套装可含：
						{style.suiteMaterials
							.map((m) => materialLabels[m] ?? m)
							.join(" / ")}
					</p>
				) : null}

				<div className="mt-auto flex items-baseline justify-between gap-2 border-t border-line pt-3">
					<span className="text-[length:var(--text-meta)] text-brown">
						{formatMoq(style.moq)}
					</span>
					<span className="font-display text-base text-ink">
						{formatReferencePrice(style.referencePriceCents)}
					</span>
				</div>

				<Link
					to={`/products/${style.slug}`}
					className="mt-1 inline-flex w-full items-center justify-center rounded-[var(--radius-sm)] bg-brick px-3 py-2 text-[length:var(--text-meta)] text-paper no-underline transition-opacity hover:text-paper hover:opacity-90"
				>
					用此样式定制
				</Link>
			</div>
		</article>
	);
}
