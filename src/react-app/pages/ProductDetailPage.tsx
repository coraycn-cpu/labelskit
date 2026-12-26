import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
	draftFromDetail,
	draftFromPreset,
	ProductParamFields,
	type ProductParamDraft,
} from "../components/ProductParamFields";
import { PhysicalCasePhoto } from "../components/PhysicalCasePhoto";
import { RecommendedMaterials } from "../components/RecommendedMaterials";
import { StyleDetailPreview } from "../components/StyleDetailPreview";
import { SwatchPreview } from "../components/SwatchPreview";
import {
	resolveMaterialTextureUrl,
	type MaterialRecord,
} from "../../shared/materials";
import {
	explainCatalogError,
	fetchCatalogMaterials,
	fetchStyle,
	fetchSuiteDetail,
	formatMoq,
	formatReferencePrice,
	type CatalogMeta,
	type StyleCard,
	type SuiteCard,
} from "../lib/catalog-api";
import { fetchStyleDetail, type StyleDetailResponse } from "../lib/detail-api";
import {
	applyBrandDraftToProject,
	loadBrandDraft,
} from "../lib/brand-draft";
import {
	createProjectFromDetail,
	createProjectFromSuite,
	explainProjectError,
	fetchProjectBundle,
	patchDesignItemParams,
} from "../lib/projects-api";

type DetailPayload =
	| { kind: "style"; item: StyleCard; meta: CatalogMeta; styleDetail: StyleDetailResponse | null }
	| {
			kind: "suite";
			item: SuiteCard;
			meta: CatalogMeta;
			members: StyleCard[];
			styleDetail: null;
	  };

interface DetailFetchState {
	key: string | null;
	detail: DetailPayload | null;
	error: string | null;
}

export function ProductDetailPage() {
	const { productId = "" } = useParams();
	const [searchParams] = useSearchParams();
	const preferSuite = searchParams.get("kind") === "suite";
	const previewBrand = (
		searchParams.get("brand") ?? loadBrandDraft().brandName
	).trim();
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

		async function load(): Promise<DetailPayload> {
			if (!productId) {
				throw new Error("missing_product_id");
			}

			if (preferSuite) {
				try {
					const { suite, meta, members } = await fetchSuiteDetail(productId);
					return {
						kind: "suite",
						item: suite,
						meta,
						members,
						styleDetail: null,
					};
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
				const { suite, meta, members } = await fetchSuiteDetail(productId);
				return {
					kind: "suite",
					item: suite,
					meta,
					members,
					styleDetail: null,
				};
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

	async function enterSuiteCanvas() {
		if (detail?.kind !== "suite") return;
		setSubmitting(true);
		setSubmitError(null);
		try {
			const draft = loadBrandDraft();
			const brandName = (searchParams.get("brand") ?? draft.brandName).trim();
			const result = await createProjectFromSuite({
				suiteId: detail.item.id,
				projectContext: brandName ? { brandName } : undefined,
			});
			const bundle = await fetchProjectBundle(result.project.id);
			await applyBrandDraftToProject(result.project.id, bundle.items, {
				brandName,
				logoDataUrl: draft.logoDataUrl,
				logoFileName: draft.logoFileName,
			});
			// 套装预设已由工厂标准化材质/尺寸/工艺/车缝位，进画板默认视为已确认。
			const allConfirmed = {
				material: true,
				dimensions: true,
				process: true,
				sewPlacement: true,
			};
			for (const item of bundle.items) {
				await patchDesignItemParams(result.project.id, item.id, {
					paramConfirmations: allConfirmed,
				});
			}
			navigate(`/canvas?projectId=${result.project.id}`);
		} catch (err: unknown) {
			setSubmitError(
				explainProjectError(
					err instanceof Error ? err.message : "create_failed",
				),
			);
		} finally {
			setSubmitting(false);
		}
	}

	async function enterCanvas() {
		if (detail?.kind !== "style" || !detail.styleDetail || !paramDraft) return;
		setSubmitting(true);
		setSubmitError(null);
		try {
			const { detail: sd } = detail.styleDetail;
			const draft = loadBrandDraft();
			const brandName = (searchParams.get("brand") ?? draft.brandName).trim();
			const langs = paramDraft.targetLanguages
				.split(/[+＋,，]/)
				.map((s) => s.trim())
				.filter(Boolean);
			const result = await createProjectFromDetail({
				sourceStyleId: detail.item.id,
				projectContext: {
					...(brandName ? { brandName } : {}),
					targetLanguages: langs.length
						? langs
						: sd.projectDefaults.targetLanguages,
				},
				itemParams: {
					quantity: paramDraft.quantity,
				},
			});
			await applyBrandDraftToProject(result.project.id, [result.firstItem], {
				brandName,
				logoDataUrl: draft.logoDataUrl,
				logoFileName: draft.logoFileName,
			});
			await patchDesignItemParams(result.project.id, result.firstItem.id, {
				paramConfirmations: {
					material: true,
					dimensions: true,
					process: true,
					sewPlacement: true,
				},
			});
			navigate(`/canvas?projectId=${result.project.id}`);
		} catch (err: unknown) {
			setSubmitError(
				explainProjectError(
					err instanceof Error ? err.message : "create_failed",
				),
			);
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
					<Link to="/styles" className="text-brown">
						样式库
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
					<p className="text-brick">
						{explainCatalogError(error)}
					</p>
					<Link to="/styles" className="text-brown">
						返回样式库
					</Link>
				</div>
			) : null}

			{detail && styleItem && styleDetail && paramDraft ? (
				<>
					<div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
						<div className="space-y-4 border border-line bg-paper p-4">
							<StyleDetailPreview
								preview={
									previewBrand
										? { ...styleItem.preview, brandMark: previewBrand }
										: styleItem.preview
								}
								facePreview={
									previewBrand
										? { ...styleItem.facePreview, logoText: previewBrand }
										: styleItem.facePreview
								}
								materialType={styleItem.materialType}
								badge={
									materialLabels[styleItem.materialType] ??
									styleItem.materialType
								}
								detail={styleDetail}
								materialTextureUrl={resolveMaterialTextureUrl(materials, {
									materialId: styleItem.materialId,
									materialName: styleDetail.itemDefaults.material,
								})}
							/>
							{styleItem.physicalCaseAssetKey ? (
								<PhysicalCasePhoto assetKey={styleItem.physicalCaseAssetKey} />
							) : null}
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

							<p className="text-[length:var(--text-body)] text-ink">
								{styleDetail.extras.wovenSpecSummary}
							</p>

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
								materialType={styleItem.materialType}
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
								<p className="mt-1 text-[length:var(--text-mark)] text-brown/90">
									卡片参考价为单物料阶梯起步单价；画板「项目报价」含多物料、版费、打样与套装费用，二者口径不同。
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
										: "进画板编辑内容"}
								</button>
								<Link
									to="/styles"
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
								空白标已带好材料、成品尺寸与折位/车缝示意；进画板后仅改可编辑区内容与数量等，换尺寸请回样式库另选空白标。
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
						{(() => {
							const mainMember = detail.members.find(
								(m) =>
									m.materialType === "double_end_main_label" ||
									m.materialType === "single_end_main_label",
							);
							const careMember = detail.members.find(
								(m) => m.materialType === "single_end_care_label",
							);
							return (
								<SwatchPreview
									preview={
										previewBrand
											? { ...detail.item.preview, brandMark: previewBrand }
											: detail.item.preview
									}
									kind="suite"
									badge="品牌套装"
									materialTextureUrl={resolveMaterialTextureUrl(materials, {
										materialId: mainMember?.materialId ?? "mat-damask-woven",
										materialName: mainMember?.defaultMaterial ?? "织唛",
									})}
									secondaryTextureUrl={resolveMaterialTextureUrl(materials, {
										materialId: careMember?.materialId ?? "mat-satin-label",
										materialName: careMember?.defaultMaterial ?? "缎面标签",
									})}
								/>
							);
						})()}
					</div>
					<div className="space-y-4 border border-line bg-paper p-6">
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
						<p className="text-[length:var(--text-mark)] text-brown">
							套装参考价为多物料组合起步示意；进入画板后的项目总价含版费、打样与物流等，请以报价面板为准。
						</p>
						<div className="flex flex-wrap gap-3">
							<button
								type="button"
								disabled={submitting}
								onClick={() => void enterSuiteCanvas()}
								className="rounded-[var(--radius-sm)] bg-brick px-4 py-2 text-paper disabled:opacity-60"
							>
								{submitting
									? "创建设计项目…"
									: "用此套装进入多物料画板"}
							</button>
							<Link
								to={
									detail.item.styleTags[0]
										? `/styles?style=${detail.item.styleTags[0]}&category=suite`
										: "/styles?category=suite"
								}
								className="rounded-[var(--radius-sm)] border border-line px-4 py-2 text-brown no-underline hover:border-brown"
							>
								浏览同风格套装
							</Link>
						</div>
						{submitError ? (
							<p className="text-brick text-[length:var(--text-meta)]">
								创建项目失败：{submitError}
							</p>
						) : null}
						<div className="border-t border-line pt-3">
							<p className="text-[length:var(--text-mark)] text-brown">
								套装内样式（可单独查看参数）
							</p>
							<ul className="mt-2 space-y-1">
								{detail.members.map((member) => (
									<li key={member.id}>
										<Link
											to={`/products/${member.slug}`}
											className="text-ink underline"
										>
											{materialLabels[member.materialType] ?? member.materialType}{" "}
											· {member.name}
										</Link>
									</li>
								))}
							</ul>
						</div>
					</div>
				</div>
			) : null}
		</section>
	);
}