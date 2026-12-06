import { Link } from "react-router-dom";
import type { RecommendedMaterial } from "../../shared/design";

interface RecommendedMaterialsProps {
	items: RecommendedMaterial[];
}

export function RecommendedMaterials({ items }: RecommendedMaterialsProps) {
	if (items.length === 0) return null;

	return (
		<div className="flex flex-wrap items-center gap-2">
			<span className="text-[length:var(--text-body)] text-brown">
				推荐一起定制：
			</span>
			{items.map((item) => (
				<Link
					key={item.styleId}
					to={`/products/${item.styleId}`}
					className="rounded-[var(--radius-sm)] border border-line bg-linen px-3 py-1.5 text-[length:var(--text-meta)] text-ink no-underline hover:border-brown"
					title={item.reason}
				>
					{item.label}
				</Link>
			))}
		</div>
	);
}