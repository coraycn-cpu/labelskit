import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
	draftFromDetail,
	draftFromPreset,
	ProductParamFields,
	type ProductParamDraft,
} from "../components/ProductParamFields";
import { RecommendedMaterials } from "../components/RecommendedMaterials";
import { StyleDetailPreview } from "../components/StyleDetailPreview";
import { SwatchPreview } from "../components/SwatchPreview";
import {
	fetchStyle,
	fetchSuite,
	formatMoq,
	formatReferencePrice,
	type CatalogMeta,
	type StyleCard,
	type SuiteCard,
} from "../lib/catalog-api";
import { fetchStyleDetail, type StyleDetailResponse } from "../lib/detail-api";
import { createProjectFromDetail } from "../lib/projects-api";

type DetailPayload =
	| { kind: "style"; item: StyleCard; meta: CatalogMeta; styleDetail: StyleDetailResponse | null }
	| { kind: "suite"; item: SuiteCard; meta: CatalogMeta; styleDetail: null };

interface DetailFetchState {
	key: string | null;
	detail: DetailPayload | null;
	error: string | null;
}

export function ProductDetailPage() {
	const { productId = "" } = useParams();
	const [searchParams] = useSearchParams();
	const preferSuite = searchParams.get("kind") === "suite";
	const requestKey = `${productId}:${preferSuite ? "suite" : "style"}`;
	const navigate = useNavigate();

	const [fetchState, setFetchState] = useState<DetailFetchState>({
		key: null,
		detail: null,
		error: null,
	});
	const [paramDraft, setParamDraft] = useState<ProductParamDraft | null>(null);
	const [activePresetId, setActivePresetId] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const [submitError, setSubmitError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;

		async function load(): Promise<DetailPayload> {
			if (!productId) {
				throw new Error("missing_product_id");
			}

			if (preferSuite) {
				try {
					const { suite, meta } = await fetchSuite(productId);
					return { kind: "suite", item: suite, meta, styleDetail: null };
				} catch {
					/* fall through */
				}
			}

			try {
				const [{ style, meta }, styleDetail] = await Promise.all([
					fetchStyle(productId),
					fetchStyleDetail(productId).catch(() => null),
				]);
				return {
					kind: "style",
					item: style,
					meta,
					styleDetail,
				};
			} catch {
				const { suite, meta } = await fetchSuite(productId);
				return { kind: "suite", item: suite, meta, styleDetail: null };
			}
		}

		load()
			.then((payload) => {
				if (!cancelled) {
					setFetchState({
						key: requestKey,
						detail: payload,
						error: null,
					});
				}
			})
			.catch((err: unknown) => {
				if (!cancelled) {
					setFetchState({
						key: requestKey,
						detail: null,
						error: err instanceof Error ? err.message : "not_found",
					});
				}
			});

		return () => {
			cancelled = true;
		};
	}, [productId, preferSuite, requestKey]);

	useEffect(() => {
		const sd =
			fetchState.key === requestKey &&
			fetchState.detail?.kind === "style"
				? fetchState.detail.styleDetail
				: null;
		if (sd) {
			setActivePresetId(sd.detail.activePresetId ?? null);
			setParamDraft(
				draftFromDetail(
					sd.detail.itemDefaults,
					sd.detail.extras.defaultLanguages,
				),
			);
		} else {
			setActivePresetId(null);
			setParamDraft(null);
		}
	}, [fetchState, requestKey]);

	const loading = fetchState.key !== requestKey;
	const detail = fetchState.key === requestKey ? fetchState.detail : null;
	const error = fetchState.key === requestKey ? fetchState.error : null;

	const materialLabels = useMemo(() => {
		const map: Record<string, string> = {};
		for (const m of detail?.meta.materialTypes ?? []) map[m.id] = m.label;
		return map;
	}, [detail]);

	const styleLabels = useMemo(() => {
		const map: Record<string, string> = {};
		for (const t of detail?.meta.styleTags ?? []) map[t.id] = t.label;
		return map;
	}, [detail]);

	async function enterCanvas() {
		if (detail?.kind !== "style" || !detail.styleDetail || !paramDraft) return;
		setSubmitting(true);
		setSubmitError(null);
		try {
			const { detail: sd } = detail.styleDetail;
			const langs = paramDraft.targetLanguages
				.split(/[+＋,，]/)
				.map((s) => s.trim())
				.filter(Boolean);
			const result = await createProjectFromDetail({
				sourceStyleId: detail.item.id,
				projectContext: {
					targetLanguages: langs.length
						? langs
						: sd.projectDefaults.targetLanguages,
				},
				itemParams: {
					material: paramDraft.material,
					foldMethod: paramDraft.foldMethod,
					process: paramDraft.process,
					sewPlacement: paramDraft.sewPlacement,
					quantity: paramDraft.quantity,
				},
			});
			navigate(`/canvas?projectId=${result.project.id}`);
		} catch (err: unknown) {
			setSubmitError(err instanceof Error ? err.message : "create_failed");
		} finally {
			setSubmitting(false);
		}
	}

	const styleDetail =
		detail?.kind === "style" ? detail.styleDetail?.detail : null;
	const styleItem = detail?.kind === "style" ? detail.item : null;

	const breadcrumbMaterial =
		detail?.kind === "suite"
			? "品牌套装"
			: styleItem
				? (materialLabels[styleItem.materialType] ?? styleItem.materialType)
				: "";

	return (
		<section className="space-y-5">
			{detail ? (
				<p className="text-[length:var(--text-meta)] text-brown">
					<Link to="/" className="text-brown">
						首页
					</Link>
					{" / "}
					{breadcrumbMaterial}
					{" / "}
					<span className="text-ink">{detail.item.name}</span>
				</p>
			) : (
				<p className="text-[length:var(--text-meta)] text-ochre">
					商品详情
				</p>
			)}

			{loading ? (
				<p className="border border-dashed border-line bg-paper p-6 text-brown">
					加载样式…
				</p>
			) : null}

			{error ? (
				<div className="space-y-3 border border-brick/40 bg-paper p-6">
					<p className="text-brick">未找到对应样式或套装（{error}）。</p>
					<Link to="/" className="text-brown">
						返回首页样式库
					</Link>
				</div>
			) : null}

			{detail && styleItem && styleDetail && paramDraft ? (
				<>
					<div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
						<div className="border border-line bg-paper p-4">
							<StyleDetailPreview
								preview={styleItem.preview}
								materialType={styleItem.materialType}
								badge={
									materialLabels[styleItem.materialType] ??
									styleItem.materialType
								}
								detail={styleDetail}
							/>
						</div>

						<div className="space-y-4 border border-line bg-paper p-6">
							<div className="flex flex-wrap gap-1.5">
								{styleItem.styleTags.map((tag) => (
									<span
										key={tag}
										className="rounded-[var(--radius-sm)] border border-line px-1.5 py-0.5 text-[length:var(--text-mark)] text-brown"
									>
										{styleLabels[tag] ?? tag}
									</span>
								))}
							</div>

							<h1 className="font-display text-[length:var(--text-hero)] leading-tight">
								{styleItem.name}
							</h1>

							<p className="text-[length:var(--text-body)] text-brown">
								适合：{styleDetail.extras.applicableGarmentLabel}
							</p>

							{styleDetail.parameterPresets &&
							styleDetail.parameterPresets.length > 1 ? (
								<div className="space-y-2">
									<p className="text-[length:var(--text-mark)] text-brown">
										参数方案
									</p>
									<div className="flex flex-wrap gap-2">
										{styleDetail.parameterPresets.map((preset) => (
											<button
												key={preset.id}
												type="button"
												className={
													activePresetId === preset.id
														? "rounded-[var(--radius-sm)] border border-brick bg-brick px-2 py-1 text-paper text-[length:var(--text-mark)]"
														: "rounded-[var(--radius-sm)] border border-line px-2 py-1 text-brown text-[length:var(--text-mark)] hover:border-brown"
												}
												onClick={() => {
													setActivePresetId(preset.id);
													setParamDraft(
														draftFromPreset(
															preset,
															styleDetail.itemDefaults,
															styleDetail.extras.defaultLanguages,
														),
													);
												}}
											>
												{preset.name}
												{preset.isDefault ? " · 默认" : ""}
											</button>
										))}
									</div>
								</div>
							) : null}

							<ProductParamFields
								itemDefaults={styleDetail.itemDefaults}
								extras={styleDetail.extras}
								draft={paramDraft}
								onChange={setParamDraft}
								parameterSchema={styleDetail.parameterSchema}
							/>

							<p className="text-[length:var(--text-mark)] text-brown">
								默认车缝位（摘要）：{styleItem.defaultSewPlacement}
							</p>

							{styleItem.isPlaceholder ? (
								<p className="rounded-[var(--radius-sm)] border border-ochre/50 bg-ai px-3 py-2 text-[length:var(--text-meta)] text-brown">
									吊牌为 MVP 占位，完整吊牌生产能力将在后续阶段开放。
								</p>
							) : null}

							<div>
								<p className="font-display text-xl text-ink">
									{formatMoq(styleItem.moq)} ·{" "}
									{formatReferencePrice(
										styleItem.referencePriceCents,
									)}
								</p>
								<p className="text-[length:var(--text-mark)] text-brown">
									{styleDetail.itemDefaults.referencePriceNote}
								</p>
							</div>

							<div className="flex flex-wrap gap-3 pt-1">
								<button
									type="button"
									disabled={submitting}
									onClick={() => void enterCanvas()}
									className="rounded-[var(--radius-sm)] bg-brick px-4 py-2 text-paper disabled:opacity-60"
								>
									{submitting
										? "创建设计项目…"
										: "用此样式进入多物料画板"}
								</button>
								<Link
									to="/"
									className="rounded-[var(--radius-sm)] border border-line px-4 py-2 text-brown no-underline hover:border-brown"
								>
									返回样式库
								</Link>
							</div>
							{submitError ? (
								<p className="text-brick text-[length:var(--text-meta)]">
									创建项目失败：{submitError}
								</p>
							) : null}
							<p className="text-[length:var(--text-meta)] text-brown">
								当前样式将作为项目中的第一个物料；进入画板后仍可修改全部参数。
							</p>
						</div>
					</div>

					<div className="space-y-4 border border-line bg-paper p-6">
						<h2 className="font-display text-xl text-ink">
							可修改内容与配套物料
						</h2>
						<p className="text-[length:var(--text-body)] text-brown">
							{styleDetail.extras.modifiableFields
								.map((f) => `✓ ${f.label}`)
								.join("　")}
						</p>
						<RecommendedMaterials
							items={styleDetail.extras.recommendedMaterials}
						/>
						<p className="text-[length:var(--text-meta)] text-brown">
							每种物料会独立确认尺寸、材质、折法、工艺和数量；品牌信息可在画板中选择同步。
						</p>
					</div>
				</>
			) : null}

			{detail?.kind === "suite" ? (
				<div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
					<div className="border border-line bg-paper p-3">
						<SwatchPreview
							preview={detail.item.preview}
							kind="suite"
							badge="品牌套装"
						/>
					</div>
					<div className="space-y-3 border border-line bg-paper p-6">
						<h1 className="font-display text-[length:var(--text-hero)]">
							{detail.item.name}
						</h1>
						<p className="text-[length:var(--text-body)] text-brown">
							包含物料：
							{detail.item.materials
								.map((m) => materialLabels[m] ?? m)
								.join(" + ")}
						</p>
						<p className="font-display text-xl text-ink">
							{formatMoq(detail.item.moq)} ·{" "}
							{detail.item.referencePriceLabel}{" "}
							{formatReferencePrice(detail.item.referencePriceCents)}
						</p>
						<p className="text-[length:var(--text-meta)] text-brown">
							套装详情请先选择单品样式进入参数确认；Phase 2
							套装一键建项将在画板阶段扩展。
						</p>
						<Link
							to="/"
							className="inline-block rounded-[var(--radius-sm)] border border-line px-4 py-2 text-brown no-underline"
						>
							浏览套装内样式
						</Link>
					</div>
				</div>
			) : null}
		</section>
	);
}