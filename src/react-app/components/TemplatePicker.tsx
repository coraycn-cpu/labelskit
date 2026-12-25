import { useEffect, useState } from "react";
import type { StyleCard } from "../../shared/catalog";
import {
	resolveMaterialTextureUrl,
	type MaterialRecord,
} from "../../shared/materials";
import {
	SUITE_ROLE_LABELS,
	suiteRoleFor,
	type SuiteRole,
} from "../../shared/suite-roles";
import { fetchCatalog, fetchCatalogMaterials } from "../lib/catalog-api";
import { fetchStyleDetail } from "../lib/detail-api";
import { SwatchPreview } from "./SwatchPreview";

interface TemplatePickerProps {
	role: SuiteRole;
	sourceStyleId?: string;
	onSelect: (style: StyleCard) => void;
	selectedStyleId?: string;
}

export function TemplatePicker({
	role,
	sourceStyleId,
	onSelect,
	selectedStyleId,
}: TemplatePickerProps) {
	const [catalog, setCatalog] = useState<StyleCard[] | "error" | null>(null);
	const [materials, setMaterials] = useState<MaterialRecord[]>([]);
	const [recommendations, setRecommendations] = useState<{
		sourceStyleId: string;
		styleIds: string[];
	} | null>(null);

	useEffect(() => {
		let cancelled = false;
		fetchCatalog()
			.then(({ styles }) => {
				if (!cancelled) setCatalog(styles);
			})
			.catch(() => {
				if (!cancelled) setCatalog("error");
			});
		void fetchCatalogMaterials()
			.then((res) => {
				if (!cancelled) setMaterials(res.materials);
			})
			.catch(() => {
				/* 无材料图时回退纯色 */
			});
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (!sourceStyleId) return;
		let cancelled = false;
		fetchStyleDetail(sourceStyleId)
			.then(({ detail }) => {
				if (!cancelled) {
					setRecommendations({
						sourceStyleId,
						styleIds: detail.extras.recommendedMaterials.map(
							({ styleId }) => styleId,
						),
					});
				}
			})
			.catch(() => {
				// 推荐不可用时仍可浏览完整目录。
			});
		return () => {
			cancelled = true;
		};
	}, [sourceStyleId]);

	if (catalog === null) return <p role="status">正在加载模板…</p>;
	if (catalog === "error") {
		return <p role="alert">模板加载失败，请重新打开选择器重试。</p>;
	}

	const label = SUITE_ROLE_LABELS[role];
	const styles = catalog.filter(
		(style) =>
			style.status === "published" &&
			!style.isPlaceholder &&
			style.wovenTaxonomy.labelKind === role &&
			suiteRoleFor(style.materialType) === role,
	);
	if (!styles.length) return <p role="status">暂无可用的{label}模板。</p>;

	const rankedIds =
		recommendations && recommendations.sourceStyleId === sourceStyleId
			? recommendations.styleIds
			: [];
	const ranks = new Map(rankedIds.map((id, rank) => [id, rank]));
	styles.sort(
		(a, b) =>
			(ranks.get(a.id) ?? rankedIds.length) - (ranks.get(b.id) ?? rankedIds.length),
	);

	return (
		<ul
			aria-label={`${label}模板`}
			className="grid gap-3"
			style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 12rem), 1fr))" }}
		>
			{styles.map((style) => {
				const selected = selectedStyleId === style.id;
				return (
					<li
						key={style.id}
						className={`min-w-0 overflow-hidden rounded-[var(--radius-sm)] border bg-paper ${selected ? "border-moss" : "border-line"}`}
					>
						<SwatchPreview
							preview={style.preview}
							face={style.facePreview}
							kind={style.materialType}
							badge={ranks.has(style.id) ? "同系列推荐" : undefined}
							materialTextureUrl={resolveMaterialTextureUrl(materials, {
								materialId: style.materialId,
								materialName: style.defaultMaterial,
							})}
							fixMethod={style.wovenTaxonomy?.fixMethod}
							sizeLabel={style.defaultSize}
						/>
						<div className="space-y-1 px-3 py-2 text-[length:var(--text-meta)] text-brown">
							<p className="font-medium text-ink">{style.name}</p>
							<p>{style.defaultMaterial} · {style.defaultSize}</p>
							<p>{style.defaultFold} · {style.defaultSewPlacement}</p>
							<button
								type="button"
								aria-label={`选择${label}：${style.name}`}
								aria-pressed={selected}
								onClick={() => onSelect(style)}
								className={`mt-1 rounded-[var(--radius-sm)] border px-3 py-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brick ${selected ? "border-moss bg-moss text-paper" : "border-line text-ink hover:border-brown"}`}
							>
								{selected ? "已选" : `选此${label}`}
							</button>
						</div>
					</li>
				);
			})}
		</ul>
	);
}
