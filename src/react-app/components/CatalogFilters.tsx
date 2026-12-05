import type { ReactNode } from "react";
import type { CatalogMeta } from "../lib/catalog-api";

export interface ActiveFilters {
	category: string;
	style: string | null;
	materialType: string | null;
	garment: string | null;
}

interface CatalogFiltersProps {
	meta: CatalogMeta;
	filters: ActiveFilters;
	onChange: (next: ActiveFilters) => void;
}

function Chip({
	active,
	onClick,
	children,
}: {
	active: boolean;
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			aria-pressed={active}
			className={[
				"cursor-pointer rounded-[var(--radius-sm)] border px-3 py-1.5 text-[length:var(--text-meta)] transition-colors",
				active
					? "border-ink bg-ink text-paper"
					: "border-line bg-paper text-brown hover:border-brown hover:text-ink",
			].join(" ")}
		>
			{children}
		</button>
	);
}

export function CatalogFilters({ meta, filters, onChange }: CatalogFiltersProps) {
	const hasActiveFilters =
		filters.category !== "all" ||
		filters.style !== null ||
		filters.materialType !== null ||
		filters.garment !== null;

	function handleCategoryClick(categoryId: string) {
		const cat = meta.categories.find((c) => c.id === categoryId);
		onChange({
			...filters,
			category: categoryId,
			materialType: cat?.kind === "material" ? null : filters.materialType,
		});
	}

	function handleMaterialTypeClick(materialId: string | null) {
		const isMaterialCategory = meta.categories.some(
			(c) => c.id === filters.category && c.kind === "material",
		);
		onChange({
			...filters,
			category: isMaterialCategory ? "all" : filters.category,
			materialType: materialId,
		});
	}

	return (
		<section
			aria-label="样式筛选"
			className="space-y-4 rounded-[var(--radius-sm)] border border-line bg-paper p-4 sm:p-5"
		>
			<div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-line pb-3">
				<div className="space-y-2">
					<p className="text-[length:var(--text-mark)] uppercase tracking-[0.12em] text-ochre">
						样式分类
					</p>
					<div className="flex flex-wrap gap-2">
						{meta.categories.map((cat) => (
							<Chip
								key={cat.id}
								active={filters.category === cat.id}
								onClick={() => handleCategoryClick(cat.id)}
							>
								{cat.label}
							</Chip>
						))}
					</div>
				</div>
				{hasActiveFilters ? (
					<button
						type="button"
						onClick={() =>
							onChange({
								category: "all",
								style: null,
								materialType: null,
								garment: null,
							})
						}
						className="cursor-pointer self-end rounded-[var(--radius-sm)] border border-line px-3 py-1.5 text-[length:var(--text-meta)] text-brick hover:border-brick"
					>
						重置筛选
					</button>
				) : null}
			</div>

			<div className="grid gap-4 md:grid-cols-3">
				<div className="space-y-2">
					<p className="text-[length:var(--text-mark)] uppercase tracking-[0.12em] text-ochre">
						按风格筛选
					</p>
					<div className="flex flex-wrap gap-1.5">
						<Chip
							active={filters.style === null}
							onClick={() => onChange({ ...filters, style: null })}
						>
							全部
						</Chip>
						{meta.styleTags.map((tag) => (
							<Chip
								key={tag.id}
								active={filters.style === tag.id}
								onClick={() => onChange({ ...filters, style: tag.id })}
							>
								{tag.label}
							</Chip>
						))}
					</div>
				</div>

				<div className="space-y-2">
					<p className="text-[length:var(--text-mark)] uppercase tracking-[0.12em] text-ochre">
						商品类型
					</p>
					<div className="flex flex-wrap gap-1.5">
						<Chip
							active={
								filters.materialType === null &&
								!meta.categories.some(
									(c) => c.id === filters.category && c.kind === "material",
								)
							}
							onClick={() => handleMaterialTypeClick(null)}
						>
							全部
						</Chip>
						{meta.materialTypes.map((m) => {
							const active =
								filters.materialType === m.id || filters.category === m.id;
							return (
								<Chip
									key={m.id}
									active={active}
									onClick={() => handleMaterialTypeClick(m.id)}
								>
									{m.label}
								</Chip>
							);
						})}
					</div>
				</div>

				<div className="space-y-2">
					<p className="text-[length:var(--text-mark)] uppercase tracking-[0.12em] text-ochre">
						适用服装
					</p>
					<div className="flex flex-wrap gap-1.5">
						<Chip
							active={filters.garment === null}
							onClick={() => onChange({ ...filters, garment: null })}
						>
							全部
						</Chip>
						{meta.garmentTypes.map((g) => (
							<Chip
								key={g.id}
								active={filters.garment === g.id}
								onClick={() => onChange({ ...filters, garment: g.id })}
							>
								{g.label}
							</Chip>
						))}
					</div>
				</div>
			</div>
		</section>
	);
}
