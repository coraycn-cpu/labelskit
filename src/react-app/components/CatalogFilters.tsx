import { useState, type ReactNode } from "react";
import type { MaterialRecord } from "../../shared/materials";
import type { CatalogMeta } from "../lib/catalog-api";

export interface ActiveFilters {
	category: string;
	style: string | null;
	materialType: string | null;
	labelKind: string | null;
	foldMethod: string | null;
	fixMethod: string | null;
	installPlacement: string | null;
	materialId: string | null;
	garment: string | null;
}

interface CatalogFiltersProps {
	meta: CatalogMeta;
	filters: ActiveFilters;
	onChange: (next: ActiveFilters) => void;
	materials?: readonly MaterialRecord[];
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

const emptyFilters = (): ActiveFilters => ({
	category: "all",
	style: null,
	materialType: null,
	labelKind: null,
	foldMethod: null,
	fixMethod: null,
	installPlacement: null,
	materialId: null,
	garment: null,
});

export function CatalogFilters({
	meta,
	filters,
	onChange,
	materials,
}: CatalogFiltersProps) {
	const secondaryCount = [
		filters.style,
		filters.foldMethod,
		filters.fixMethod,
		filters.installPlacement,
		filters.garment,
		filters.materialId,
	].filter(Boolean).length;
	const [moreOpen, setMoreOpen] = useState(() => secondaryCount > 0);
	const showSecondary = moreOpen || secondaryCount > 0;

	const hasActiveFilters =
		filters.category !== "all" ||
		filters.style !== null ||
		filters.labelKind !== null ||
		filters.foldMethod !== null ||
		filters.fixMethod !== null ||
		filters.installPlacement !== null ||
		filters.materialId !== null ||
		filters.materialType !== null ||
		filters.garment !== null;

	function handleCategoryClick(categoryId: string) {
		const matched = meta.categories.find((c) => c.id === categoryId);
		const nextLabelKind =
			matched?.labelKind ??
			(categoryId === "main" || categoryId === "size" || categoryId === "care"
				? categoryId
				: null);
		onChange({
			...filters,
			category: categoryId,
			labelKind: nextLabelKind,
		});
	}

	return (
		<section
			aria-label="样式筛选"
			className="space-y-4 rounded-[var(--radius-sm)] border border-line bg-paper p-4 sm:p-5"
		>
			<div
				className={`flex flex-wrap items-end justify-between gap-3 ${
					showSecondary ? "border-b border-dashed border-line pb-3" : ""
				}`}
			>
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
				<div className="flex flex-wrap items-center gap-2">
					<button
						type="button"
						data-catalog-more-filters=""
						aria-expanded={showSecondary}
						onClick={() => setMoreOpen((v) => !v)}
						className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-linen px-3 py-1.5 text-[length:var(--text-meta)] text-ink hover:border-brown"
					>
						更多筛选{secondaryCount > 0 ? `（${secondaryCount}）` : ""}
						{showSecondary ? " ▴" : " ▾"}
					</button>
					{hasActiveFilters ? (
						<button
							type="button"
							onClick={() => onChange(emptyFilters())}
							className="cursor-pointer rounded-[var(--radius-sm)] border border-line px-3 py-1.5 text-[length:var(--text-meta)] text-brick hover:border-brick"
						>
							重置筛选
						</button>
					) : null}
				</div>
			</div>

			{showSecondary ? (
				<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
					<FacetRow
						title="按风格"
						active={filters.style === null}
						onClear={() => onChange({ ...filters, style: null })}
					>
						{meta.styleTags.map((tag) => (
							<Chip
								key={tag.id}
								active={filters.style === tag.id}
								onClick={() => onChange({ ...filters, style: tag.id })}
							>
								{tag.label}
							</Chip>
						))}
					</FacetRow>

					<FacetRow
						title="适用服装"
						active={filters.garment === null}
						onClear={() => onChange({ ...filters, garment: null })}
					>
						{meta.garmentTypes.map((g) => (
							<Chip
								key={g.id}
								active={filters.garment === g.id}
								onClick={() => onChange({ ...filters, garment: g.id })}
							>
								{g.label}
							</Chip>
						))}
					</FacetRow>

					{materials && materials.length > 0 ? (
						<FacetRow
							title="材质"
							active={filters.materialId === null}
							onClear={() => onChange({ ...filters, materialId: null })}
						>
							{materials.map((mat) => (
								<Chip
									key={mat.id}
									active={filters.materialId === mat.id}
									onClick={() =>
										onChange({
											...filters,
											materialId: filters.materialId === mat.id ? null : mat.id,
										})
									}
								>
									{mat.name}
								</Chip>
							))}
						</FacetRow>
					) : null}

					<FacetRow
						title="折叠"
						active={filters.foldMethod === null}
						onClear={() => onChange({ ...filters, foldMethod: null })}
					>
						{meta.foldMethods.map((m) => (
							<Chip
								key={m.id}
								active={filters.foldMethod === m.id}
								onClick={() =>
									onChange({
										...filters,
										foldMethod: filters.foldMethod === m.id ? null : m.id,
									})
								}
							>
								{m.label}
							</Chip>
						))}
					</FacetRow>

					<FacetRow
						title="固定"
						active={filters.fixMethod === null}
						onClear={() => onChange({ ...filters, fixMethod: null })}
					>
						{meta.fixMethods.map((m) => (
							<Chip
								key={m.id}
								active={filters.fixMethod === m.id}
								onClick={() =>
									onChange({
										...filters,
										fixMethod: filters.fixMethod === m.id ? null : m.id,
									})
								}
							>
								{m.label}
							</Chip>
						))}
					</FacetRow>

					<FacetRow
						title="安装位置"
						active={filters.installPlacement === null}
						onClear={() => onChange({ ...filters, installPlacement: null })}
					>
						{meta.installPlacements.map((m) => (
							<Chip
								key={m.id}
								active={filters.installPlacement === m.id}
								onClick={() =>
									onChange({
										...filters,
										installPlacement:
											filters.installPlacement === m.id ? null : m.id,
									})
								}
							>
								{m.label}
							</Chip>
						))}
					</FacetRow>
				</div>
			) : null}
		</section>
	);
}

function FacetRow({
	title,
	active,
	onClear,
	children,
}: {
	title: string;
	active: boolean;
	onClear: () => void;
	children: ReactNode;
}) {
	return (
		<div className="space-y-2">
			<div className="flex items-center justify-between gap-2">
				<p className="text-[length:var(--text-mark)] uppercase tracking-[0.12em] text-ochre">
					{title}
				</p>
				{!active ? (
					<button
						type="button"
						className="text-[length:var(--text-mark)] text-brick"
						onClick={onClear}
					>
						清除
					</button>
				) : null}
			</div>
			<div className="flex flex-wrap gap-1.5">
				<Chip active={active} onClick={onClear}>
					全部
				</Chip>
				{children}
			</div>
		</div>
	);
}