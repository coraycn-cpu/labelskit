import { Link } from "react-router-dom";
import type { RetailGoodRecord } from "../../shared/retail-goods";
import { RETAIL_GOOD_CATEGORY_LABELS } from "../../shared/retail-goods";
import { formatUsdCents } from "../lib/catalog-api";
import { retailImageUrl } from "../lib/retail-api";

export function RetailGoodCard({ good }: { good: RetailGoodRecord }) {
	const img = retailImageUrl(good.imageAssetKey);

	return (
		<article className="flex flex-col rounded-[var(--radius-sm)] border border-line bg-paper">
			<div className="relative flex h-36 items-center justify-center border-b border-line bg-linen/40">
				{img ? (
					<img
						src={img}
						alt=""
						className="max-h-full max-w-full object-contain p-3"
					/>
				) : (
					<span className="text-[length:var(--text-mark)] text-brown">
						{RETAIL_GOOD_CATEGORY_LABELS[good.category]}
					</span>
				)}
			</div>
			<div className="flex flex-1 flex-col gap-2 p-4">
				<p className="text-[length:var(--text-mark)] text-ochre">
					{RETAIL_GOOD_CATEGORY_LABELS[good.category]} · MOQ {good.moq}
				</p>
				<h3 className="font-display text-lg text-ink">{good.name}</h3>
				<p className="line-clamp-2 text-[length:var(--text-body)] text-brown">
					{good.description}
				</p>
				<div className="mt-auto flex items-baseline justify-between gap-2 border-t border-line pt-3">
					<span className="font-display text-ink">
						{formatUsdCents(good.unitPriceCents)}
						<span className="text-[length:var(--text-mark)] text-brown">
							{" "}/ 件
						</span>
					</span>
					<Link
						to={`/goods/${good.slug}`}
						className="rounded-[var(--radius-sm)] bg-brick px-3 py-1.5 text-[length:var(--text-meta)] text-paper no-underline transition-opacity hover:text-paper hover:opacity-90"
					>
						查看并下单
					</Link>
				</div>
			</div>
		</article>
	);
}