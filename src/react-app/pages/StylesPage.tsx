import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
	SUITE_ROLE_LABELS,
	SUITE_ROLE_ORDER,
	type SuiteRole,
} from "../../shared/suite-roles";
import {
	CatalogFilters,
	type ActiveFilters,
} from "../components/CatalogFilters";
import { ProcessSteps } from "../components/ProcessSteps";
import { StyleCard } from "../components/StyleCard";
import { SuiteCard } from "../components/SuiteCard";
import { TemplatePicker } from "../components/TemplatePicker";
import {
	resolveMaterialTextureUrl,
	type MaterialRecord,
} from "../../shared/materials";
import {
	explainCatalogError,
	fetchCatalog,
	fetchCatalogMaterials,
	type CatalogListResponse,
	type CatalogMeta,
	type StyleCard as StyleCardData,
} from "../lib/catalog-api";
import {
	applyBrandDraftToProject,
	hasSavedBrandDraft,
	loadBrandDraft,
} from "../lib/brand-draft";
import {
	createProjectFromSelection,
	explainProjectError,
	fetchProjectBundle,
	patchDesignItemParams,
} from "../lib/projects-api";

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

function CustomSuiteBuilder({ defaultOpen = false }: { defaultOpen?: boolean }) {
	const navigate = useNavigate();
	const [role, setRole] = useState<SuiteRole | null>(
		defaultOpen ? SUITE_ROLE_ORDER[0] : null,
	);
	const [selection, setSelection] =
		useState<Partial<Record<SuiteRole, StyleCardData>>>({});
	const [submitting, setSubmitting] = useState(false);
	const pending = useRef(false);
	const [error, setError] = useState<string | null>(null);
	const items = SUITE_ROLE_ORDER.flatMap((slot) => {
		const style = selection[slot];
		return style ? [{ styleId: style.id }] : [];
	});
	const complete = items.length === SUITE_ROLE_ORDER.length;
	const sourceRole = SUITE_ROLE_ORDER.find((slot) => slot !== role && selection[slot]);

	async function createSuite() {
		if (!complete || pending.current) return;
		pending.current = true;
		setSubmitting(true);
		setError(null);
		try {
			const { project } = await createProjectFromSelection({ items });
			const bundle = await fetchProjectBundle(project.id);
			const allConfirmed = {
				material: true,
				dimensions: true,
				process: true,
				sewPlacement: true,
			};
			for (const item of bundle.items) {
				await patchDesignItemParams(project.id, item.id, {
					paramConfirmations: allConfirmed,
				});
			}
			if (hasSavedBrandDraft()) {
				const draft = loadBrandDraft();
				await applyBrandDraftToProject(project.id, bundle.items, {
					brandName: draft.brandName,
					logoDataUrl: draft.logoDataUrl,
					logoFileName: draft.logoFileName,
				});
			}
			navigate(`/canvas?projectId=${encodeURIComponent(project.id)}`);
		} catch (err) {
			setError(err instanceof Error ? explainProjectError(err.message) : "请重试");
		} finally {
			pending.current = false;
			setSubmitting(false);
		}
	}

	return (
		<section
			id="custom-suite-picker"
			className="scroll-mt-6 rounded-[var(--radius-sm)] border border-line bg-paper p-4"
		>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h2 className="font-display text-[length:var(--text-module)]">
						自选三件套
					</h2>
					<p className="text-[length:var(--text-meta)] text-brown">
						主唛、码标、洗水标各选一款，在同一个画板中定制。
					</p>
				</div>
				<button
					type="button"
					aria-expanded={role !== null}
					aria-controls="custom-suite-picker-panel"
					disabled={submitting}
					onClick={() => setRole(role ? null : SUITE_ROLE_ORDER[0])}
					className="cursor-pointer rounded-[var(--radius-sm)] border border-brown px-3 py-2 text-[length:var(--text-meta)] text-ink hover:border-brick hover:text-brick disabled:opacity-50"
				>
					{role ? "收起自选" : "自选模板"}
				</button>
			</div>
			<div id="custom-suite-picker-panel">
				{role ? (
					<fieldset
						disabled={submitting}
						className="mt-4 min-w-0 space-y-4 border-t border-line pt-4"
					>
						<legend className="sr-only">选择三件套模板</legend>
						<div className="grid gap-2 sm:grid-cols-3">
							{SUITE_ROLE_ORDER.map((slot) => (
								<button
									key={slot}
									type="button"
									aria-pressed={role === slot}
									onClick={() => setRole(slot)}
									className={`min-w-0 cursor-pointer rounded-[var(--radius-sm)] border px-3 py-2 text-left text-[length:var(--text-meta)] ${role === slot ? "border-moss bg-moss/10" : "border-line hover:border-brown"}`}
								>
									<span className="font-medium text-ink">
										{SUITE_ROLE_LABELS[slot]}
									</span>
									<span className="block wrap-break-word text-brown">
										{selection[slot]?.name ?? "未选择"}
									</span>
								</button>
							))}
						</div>
						<TemplatePicker
							role={role}
							sourceStyleId={sourceRole ? selection[sourceRole]?.id : undefined}
							selectedStyleId={selection[role]?.id}
							onSelect={(style) => {
								setSelection((current) => ({ ...current, [role]: style }));
								setError(null);
							}}
						/>
						{error ? (
							<p role="alert" className="text-brick">创建套装失败：{error}。</p>
						) : null}
						<button
							type="button"
							disabled={!complete}
							onClick={createSuite}
							className="cursor-pointer rounded-[var(--radius-sm)] bg-brick px-4 py-2 text-[length:var(--text-meta)] text-paper hover:opacity-90 disabled:opacity-50"
						>
							{submitting ? "正在创建…" : "确认并进入画板"}
						</button>
					</fieldset>
				) : null}
			</div>
		</section>
	);
}

export function StylesPage() {
	const [searchParams, setSearchParams] = useSearchParams();
	const queryKey = searchParams.toString();
	const defaultOpenPicker = searchParams.get("builder") === "1";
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
	const [materials, setMaterials] = useState<MaterialRecord[]>([]);

	useEffect(() => {
		let cancelled = false;
		void fetchCatalogMaterials()
			.then((res) => {
				if (!cancelled) setMaterials(res.materials);
			})
			.catch(() => {
				/* 无后台材料图时回退纯色 */
			});
		return () => {
			cancelled = true;
		};
	}, []);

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
		for (const m of meta?.materialTypes ?? []) {
			map[m.id] = m.label;
		}
		for (const k of meta?.labelKinds ?? []) {
			map[k.id] = k.label;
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
			<header className="space-y-1 border-b border-line pb-4">
				<p className="text-[length:var(--text-mark)] uppercase tracking-[0.14em] text-ochre">
					All Styles · 工艺与标种检索
				</p>
				<h1 className="font-display text-[length:var(--text-hero)] leading-tight text-ink">
					全部样式与模板库
				</h1>
				<p className="text-[length:var(--text-body)] text-brown">
					按标种、风格、折叠、固定方式、安装位置或适用服装筛选；也可自选三件套进入画板。
				</p>
			</header>

			<section id="style-library" className="scroll-mt-6 space-y-5">
				<CustomSuiteBuilder defaultOpen={defaultOpenPicker} />

				{meta ? (
					<CatalogFilters
						meta={meta}
						filters={filters}
						onChange={handleFilterChange}
						materials={materials}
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
												materialTextureUrl={resolveMaterialTextureUrl(materials, {
													materialId: style.materialId,
													materialName: style.defaultMaterial,
												})}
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
												materialTextureUrl={resolveMaterialTextureUrl(materials, {
													materialId: "mat-damask-woven",
													materialName: "织唛",
												})}
												secondaryTextureUrl={resolveMaterialTextureUrl(materials, {
													materialId: "mat-satin-label",
													materialName: "缎面标签",
												})}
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
