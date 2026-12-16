import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
	CatalogFilters,
	type ActiveFilters,
} from "../components/CatalogFilters";
import { HomeHeroPoster } from "../components/HomeHeroPoster";
import { ProcessSteps } from "../components/ProcessSteps";
import { StyleCard } from "../components/StyleCard";
import { SuiteCard } from "../components/SuiteCard";
import {
	explainCatalogError,
	fetchCatalog,
	type CatalogListResponse,
	type CatalogMeta,
} from "../lib/catalog-api";

function filtersFromParams(params: URLSearchParams): ActiveFilters {
	return {
		category: params.get("category") || "all",
		style: params.get("style"),
		materialType: params.get("materialType"),
		labelKind: params.get("labelKind"),
		foldMethod: params.get("foldMethod"),
		fixMethod: params.get("fixMethod"),
		installPlacement: params.get("installPlacement"),
		materialId: params.get("materialId"),
		garment: params.get("garment"),
	};
}

function paramsFromFilters(filters: ActiveFilters): URLSearchParams {
	const next = new URLSearchParams();
	if (filters.category && filters.category !== "all") {
		next.set("category", filters.category);
	}
	if (filters.style) next.set("style", filters.style);
	if (filters.materialType) next.set("materialType", filters.materialType);
	if (filters.labelKind) next.set("labelKind", filters.labelKind);
	if (filters.foldMethod) next.set("foldMethod", filters.foldMethod);
	if (filters.fixMethod) next.set("fixMethod", filters.fixMethod);
	if (filters.installPlacement) {
		next.set("installPlacement", filters.installPlacement);
	}
	if (filters.materialId) next.set("materialId", filters.materialId);
	if (filters.garment) next.set("garment", filters.garment);
	return next;
}

interface CatalogFetchState {
	key: string | null;
	data: CatalogListResponse | null;
	error: string | null;
}

export function HomePage() {
	const [searchParams, setSearchParams] = useSearchParams();
	const queryKey = searchParams.toString();
	const filters = useMemo(
		() => filtersFromParams(new URLSearchParams(queryKey)),
		[queryKey],
	);

	const [fetchState, setFetchState] = useState<CatalogFetchState>({
		key: null,
		data: null,
		error: null,
	});
	const [cachedMeta, setCachedMeta] = useState<CatalogMeta | null>(null);

	useEffect(() => {
		let cancelled = false;

		fetchCatalog(filters)
			.then((res) => {
				if (!cancelled) {
					setFetchState({ key: queryKey, data: res, error: null });
					setCachedMeta(res.meta);
				}
			})
			.catch((err: unknown) => {
				if (!cancelled) {
					setFetchState({
						key: queryKey,
						data: null,
						error: err instanceof Error ? err.message : "load_failed",
					});
				}
			});

		return () => {
			cancelled = true;
		};
	}, [filters, queryKey]);

	const loading = fetchState.key !== queryKey;
	const data = fetchState.data;
	const error = fetchState.key === queryKey ? fetchState.error : null;
	const meta = data?.meta ?? cachedMeta;

	const styleLabels = useMemo(() => {
		const map: Record<string, string> = {};
		for (const tag of meta?.styleTags ?? []) map[tag.id] = tag.label;
		return map;
	}, [meta]);

	const materialLabels = useMemo(() => {
		const map: Record<string, string> = {};
		for (const m of meta?.labelKinds ?? meta?.materialTypes ?? []) {
			map[m.id] = m.label;
		}
		return map;
	}, [meta]);

	const showStyles = filters.category !== "suite";
	const showSuites =
		filters.category === "all" || filters.category === "suite";

	function handleFilterChange(next: ActiveFilters) {
		setSearchParams(paramsFromFilters(next), { replace: true });
	}

	return (
		<div className="space-y-8">
			<HomeHeroPoster />

			<section id="style-library" className="scroll-mt-6 space-y-5">
				{meta ? (
					<CatalogFilters
						meta={meta}
						filters={filters}
						onChange={handleFilterChange}
					/>
				) : null}

				<div className="flex flex-wrap items-end justify-between gap-2">
					<h2 className="font-display text-[length:var(--text-module)]">
						{filters.category === "suite" ? "品牌套装" : "样式样卡"}
					</h2>
					{data ? (
						<p className="text-[length:var(--text-meta)] text-brown">
							{showStyles ? `${data.styles.length} 个样式` : null}
							{showStyles && showSuites ? " · " : null}
							{showSuites ? `${data.suites.length} 个套装` : null}
						</p>
					) : null}
				</div>

				{loading ? (
					<p className="border border-dashed border-line bg-paper p-6 text-[length:var(--text-body)] text-brown">
						正在加载样式库…
					</p>
				) : null}

				{error ? (
					<p className="border border-brick/40 bg-paper p-6 text-[length:var(--text-body)] text-brick">
						样式库加载失败：{explainCatalogError(error)}。请确认 API{" "}
						`/api/catalog` 可用。
					</p>
				) : null}

				{!loading && !error && data ? (
					<>
						{showStyles ? (
							<div className="space-y-3">
								{filters.category === "all" ? (
									<p className="text-[length:var(--text-meta)] text-ochre">
										01 单物料样式
									</p>
								) : null}
								{data.styles.length === 0 ? (
									<p className="border border-dashed border-line bg-paper p-6 text-[length:var(--text-body)] text-brown">
										{filters.garment === "bag"
											? "MVP 暂无适用于「包袋」的样式样卡；包袋辅料将在后续版本补充。可重置筛选浏览服装类样式。"
											: "当前筛选下没有样式，试试重置或切换风格。"}
									</p>
								) : (
									<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
										{data.styles.map((style) => (
											<StyleCard
												key={style.id}
												style={style}
												materialLabel={
													materialLabels[style.wovenTaxonomy.labelKind] ??
													style.wovenTaxonomy.labelKind
												}
												styleLabels={styleLabels}
												materialLabels={materialLabels}
											/>
										))}
									</div>
								)}
							</div>
						) : null}

						{showSuites ? (
							<div className="space-y-3">
								{filters.category === "all" ? (
									<p className="pt-2 text-[length:var(--text-meta)] text-ochre">
										02 品牌套装
									</p>
								) : null}
								{data.suites.length === 0 ? (
									<p className="border border-dashed border-line bg-paper p-6 text-[length:var(--text-body)] text-brown">
										当前筛选下没有匹配的品牌套装。
									</p>
								) : (
									<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
										{data.suites.map((suite) => (
											<SuiteCard
												key={suite.id}
												suite={suite}
												materialLabels={materialLabels}
												styleLabels={styleLabels}
											/>
										))}
									</div>
								)}
							</div>
						) : null}
					</>
				) : null}
			</section>

			<div id="process" className="scroll-mt-6">
				<ProcessSteps />
			</div>
		</div>
	);
}
