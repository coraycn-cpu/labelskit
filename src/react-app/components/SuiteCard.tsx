import { Link } from "react-router-dom";
import {
	formatMoq,
	formatReferencePrice,
	type SuiteCard as SuiteCardData,
} from "../lib/catalog-api";
import { SwatchPreview } from "./SwatchPreview";

interface SuiteCardProps {
	suite: SuiteCardData;
	materialLabels: Record<string, string>;
	styleLabels: Record<string, string>;
	materialTextureUrl?: string;
	secondaryTextureUrl?: string;
}

export function SuiteCard({
	suite,
	materialLabels,
	styleLabels,
	materialTextureUrl,
	secondaryTextureUrl,
}: SuiteCardProps) {
	const materialText = suite.materials
		.map((m) => materialLabels[m] ?? m)
		.join(" + ");

	return (
		<article className="flex flex-col rounded-[var(--radius-sm)] border border-brown/50 bg-paper">
			<SwatchPreview
				preview={suite.preview}
				kind="suite"
				badge="品牌套装"
				materialTextureUrl={materialTextureUrl}
				secondaryTextureUrl={secondaryTextureUrl}
			/>
			<div className="flex flex-1 flex-col gap-2 p-4">
				<div className="flex flex-wrap items-center gap-1.5">
					{suite.styleTags.map((tag) => (
						<span
							key={tag}
							className="rounded-[var(--radius-sm)] border border-line px-1.5 py-0.5 text-[length:var(--text-mark)] text-brown"
						>
							{styleLabels[tag] ?? tag}
						</span>
					))}
					<span className="rounded-[var(--radius-sm)] border border-ochre/50 bg-ai px-1.5 py-0.5 text-[length:var(--text-mark)] text-brown">
						含 {suite.materials.length} 项物料
					</span>
				</div>

				<h3 className="font-display text-[length:var(--text-module)] leading-snug">
					{suite.name}
				</h3>

				<p className="text-[length:var(--text-meta)] text-brown">
					{materialText}
				</p>

				<div className="mt-auto flex items-baseline justify-between gap-2 border-t border-line pt-3">
					<span className="text-[length:var(--text-meta)] text-brown">
						{formatMoq(suite.moq)}
					</span>
					<span className="font-display text-base text-ink">
						{suite.referencePriceLabel}{" "}
						{formatReferencePrice(suite.referencePriceCents)}
					</span>
				</div>

				<Link
					to={`/products/${suite.slug}?kind=suite`}
					className="mt-1 inline-flex w-full items-center justify-center rounded-[var(--radius-sm)] bg-brick px-3 py-2 text-[length:var(--text-meta)] text-paper no-underline transition-opacity hover:text-paper hover:opacity-90"
				>
					用此套装定制
				</Link>
			</div>
		</article>
	);
}
