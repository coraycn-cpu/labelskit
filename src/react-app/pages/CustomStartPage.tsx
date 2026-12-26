import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
	isMainLabelType,
	type MaterialType,
	type StyleCard,
} from "../../shared/catalog";
import {
	CUSTOM_START_MATERIALS,
	MATERIAL_TYPE_LABELS,
	buildCustomItemParams,
} from "../../shared/custom-defaults";
import { DEFAULT_ITEM_CONTENT } from "../../shared/item-content";
import { primaryLogoImageParamKey } from "../../shared/item-definition";
import { getCodeProductTypeSpec } from "../../shared/product-types";
import { parseSizeLabelMm } from "../../shared/sewing-spec";
import {
	computeItemQuoteLine,
	computeProjectQuote,
	formatUsd,
} from "../../shared/quote";
import {
	FIX_METHOD_LABELS,
	INSTALL_PLACEMENT_LABELS,
	WOVEN_FOLD_LABELS,
} from "../../shared/woven-taxonomy";
import {
	resolveFixMethodForItem,
	resolveFoldMethodForItem,
} from "../../shared/sew-guide-geometry";
import type { UploadFileKind } from "../../shared/upload-source";
import {
	applyBrandDraftToProject,
	loadBrandDraft,
} from "../lib/brand-draft";
import { fetchCatalog } from "../lib/catalog-api";
import {
	fetchStyleDetail,
	type StyleDetailResponse,
} from "../lib/detail-api";
import {
	createProjectFromDetail,
	createProjectFromUpload,
	explainProjectError,
	patchDesignItemParams,
	uploadParamImage,
} from "../lib/projects-api";

type StartTab = "template" | "upload";

export function CustomStartPage() {
	const navigate = useNavigate();
	const savedDraft = useMemo(() => loadBrandDraft(), []);
	const [tab, setTab] = useState<StartTab>("template");
	const [materialType, setMaterialType] =
		useState<MaterialType>("single_end_care_label");
	const [brandName, setBrandName] = useState(
		() => savedDraft.brandName.trim() || "YOUR BRAND",
	);
	const [styleCode, setStyleCode] = useState("CUSTOM-001");
	const [quantity, setQuantity] = useState<number>(100);
	const [catalogStyles, setCatalogStyles] = useState<StyleCard[]>([]);
	const [loadingTemplates, setLoadingTemplates] = useState(true);
	const [templateDetailCache, setTemplateDetailCache] = useState<
		Record<string, StyleDetailResponse>
	>({});
	const [detailFailedIds, setDetailFailedIds] = useState<string[]>([]);
	const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
		null,
	);
	const [fileName, setFileName] = useState("care-label-reference.pdf");
	const [selectedFile, setSelectedFile] = useState<File | null>(null);
	const [uploadKind, setUploadKind] = useState<UploadFileKind>("legacy_label");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		setLoadingTemplates(true);
		void fetchCatalog()
			.then((res) => {
				if (!cancelled) {
					setCatalogStyles(res.styles.filter((s) => s.status === "published"));
				}
			})
			.catch(() => {
				if (!cancelled) setCatalogStyles([]);
			})
			.finally(() => {
				if (!cancelled) setLoadingTemplates(false);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const matchingTemplates = useMemo(
		() => catalogStyles.filter((s) => s.materialType === materialType),
		[catalogStyles, materialType],
	);

	const selectedTemplate = useMemo(
		() =>
			matchingTemplates.find((t) => t.id === selectedTemplateId) ??
			matchingTemplates[0] ??
			null,
		[matchingTemplates, selectedTemplateId],
	);

	useEffect(() => {
		if (
			!selectedTemplate ||
			templateDetailCache[selectedTemplate.id] ||
			detailFailedIds.includes(selectedTemplate.id)
		) {
			return;
		}
		let cancelled = false;
		void fetchStyleDetail(selectedTemplate.id)
			.then((detail) => {
				if (!cancelled) {
					setTemplateDetailCache((prev) => ({
						...prev,
						[selectedTemplate.id]: detail,
					}));
				}
			})
			.catch(() => {
				if (!cancelled) {
					setDetailFailedIds((prev) =>
						prev.includes(selectedTemplate.id)
							? prev
							: [...prev, selectedTemplate.id],
					);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [selectedTemplate, templateDetailCache, detailFailedIds]);

	const selectedDetail = selectedTemplate
		? (templateDetailCache[selectedTemplate.id] ?? null)
		: null;
	const loadingDetail = Boolean(
		selectedTemplate &&
			!selectedDetail &&
			!detailFailedIds.includes(selectedTemplate.id),
	);

	const moq = selectedDetail?.detail.itemDefaults.moq ?? selectedTemplate?.moq ?? 50;
	const effectiveQty = Math.max(moq, quantity || moq);

	const previewParams = useMemo(() => {
		if (selectedDetail) {
			return {
				...selectedDetail.detail.itemDefaults,
				quantity: effectiveQty,
			};
		}
		if (selectedTemplate) {
			const parsedSize = parseSizeLabelMm(selectedTemplate.defaultSize);
			return buildCustomItemParams(materialType, {
				quantity: effectiveQty,
				moq: selectedTemplate.moq,
				referencePriceCents: selectedTemplate.referencePriceCents,
				...(parsedSize
					? {
							finishedWidthMm: parsedSize.widthMm,
							finishedHeightMm: parsedSize.heightMm,
						}
					: {}),
				material: selectedTemplate.defaultMaterial,
				foldMethod: selectedTemplate.defaultFold,
				sewPlacement: selectedTemplate.defaultSewPlacement,
				wovenTaxonomy: selectedTemplate.wovenTaxonomy,
			});
		}
		return buildCustomItemParams(materialType, { quantity: effectiveQty });
	}, [selectedDetail, selectedTemplate, materialType, effectiveQty]);

	const liveQuote = useMemo(() => {
		const confirmedParams = {
			...previewParams,
			paramConfirmations: {
				material: true,
				dimensions: true,
				process: true,
				sewPlacement: true,
			},
		};
		const quote = computeProjectQuote([
			{
				id: "preview",
				projectId: "preview",
				templateId: null,
				source: selectedTemplate ? "template" : "custom",
				materialType,
				name: selectedTemplate?.name ?? (MATERIAL_TYPE_LABELS[materialType] ?? materialType),
				params: confirmedParams,
				content: DEFAULT_ITEM_CONTENT,
				status: "draft",
				sortOrder: 0,
			},
		]);
		const line =
			quote.itemLines[0] ??
			computeItemQuoteLine({
				id: "preview",
				materialType,
				name: selectedTemplate?.name ?? (MATERIAL_TYPE_LABELS[materialType] ?? materialType),
				params: confirmedParams,
			});
		return { quote, line };
	}, [materialType, previewParams, selectedTemplate]);

	const lockedFold = resolveFoldMethodForItem(
		materialType,
		previewParams.wovenTaxonomy?.wovenFoldMethod ??
			selectedTemplate?.wovenTaxonomy?.wovenFoldMethod,
		previewParams.foldMethod,
	);
	const lockedFix = resolveFixMethodForItem(
		materialType,
		previewParams.wovenTaxonomy?.fixMethod ??
			selectedTemplate?.wovenTaxonomy?.fixMethod,
	);
	const lockedInstall =
		previewParams.wovenTaxonomy?.installPlacement ??
		selectedTemplate?.wovenTaxonomy?.installPlacement ??
		(materialType === "single_end_care_label" ? "side_seam" : "back_neck");

	async function startFromTemplate() {
		if (!selectedTemplate) {
			setError("当前物料类型暂无已发布空白标模板，请先在后台发布模板或改用上传旧标。");
			return;
		}
		setSubmitting(true);
		setError(null);
		try {
			const result = await createProjectFromDetail({
				sourceStyleId: selectedTemplate.id,
				projectContext: {
					brandName,
					styleCode,
					targetLanguages: ["English"],
				},
				itemParams: {
					quantity: effectiveQty,
				},
			});
			await patchDesignItemParams(result.project.id, result.firstItem.id, {
				paramConfirmations: {
					material: true,
					dimensions: true,
					process: true,
					sewPlacement: true,
				},
			});
			if (isMainLabelType(materialType) && savedDraft.logoDataUrl) {
				await applyBrandDraftToProject(
					result.project.id,
					[result.firstItem],
					{
						brandName,
						logoDataUrl: savedDraft.logoDataUrl,
						logoFileName: savedDraft.logoFileName,
						includeText: true,
						includeImage: true,
					},
				);
			}
			void navigate(`/canvas?projectId=${encodeURIComponent(result.project.id)}`);
		} catch (e) {
			setError(
				explainProjectError(
					e instanceof Error ? e.message : "create_failed",
				),
			);
		} finally {
			setSubmitting(false);
		}
	}

	async function startFromUpload() {
		setSubmitting(true);
		setError(null);
		try {
			const effectiveName = selectedFile?.name ?? fileName;
			const effectiveMime =
				selectedFile?.type ||
				(effectiveName.toLowerCase().endsWith(".pdf")
					? "application/pdf"
					: "image/png");
			const result = await createProjectFromUpload({
				materialType,
				fileName: effectiveName,
				mimeType: effectiveMime,
				kind: uploadKind,
				projectContext: { brandName, styleCode },
			});
			if (
				selectedFile &&
				(effectiveMime === "image/png" || effectiveMime === "image/jpeg") &&
				isMainLabelType(materialType)
			) {
				const spec = getCodeProductTypeSpec(materialType);
				const logoParamKey = primaryLogoImageParamKey(spec);
				if (logoParamKey) {
					await uploadParamImage(
						result.project.id,
						result.firstItem.id,
						logoParamKey,
						selectedFile,
					);
				}
			}
			void navigate(`/canvas?projectId=${encodeURIComponent(result.project.id)}`);
		} catch (e) {
			setError(
				explainProjectError(
					e instanceof Error ? e.message : "upload_start_failed",
				),
			);
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<section className="mx-auto max-w-2xl space-y-6">
			<div>
				<p className="text-[length:var(--text-meta)] text-ochre">
					快速开单
				</p>
				<h1 className="font-display text-[length:var(--text-hero)]">
					从空白标模板或上传开始
				</h1>
				<p className="mt-2 max-w-xl text-[length:var(--text-body)] text-brown">
					折位、固定方式、安装位置与成品尺寸由标准空白标模板统一锁定，确保打样与大货生产严格对齐。
				</p>
			</div>

			<div className="flex gap-2">
				<button
					type="button"
					className={`cursor-pointer rounded-[var(--radius-sm)] border px-3 py-1.5 ${
						tab === "template"
							? "border-ink bg-paper text-ink"
							: "border-line text-brown"
					}`}
					onClick={() => setTab("template")}
				>
					从空白标模板新建
				</button>
				<button
					type="button"
					className={`cursor-pointer rounded-[var(--radius-sm)] border px-3 py-1.5 ${
						tab === "upload"
							? "border-ink bg-paper text-ink"
							: "border-line text-brown"
					}`}
					onClick={() => setTab("upload")}
				>
					上传已有文件
				</button>
				<Link
					to="/projects"
					className="ml-auto self-center text-[length:var(--text-mark)] text-brown underline"
				>
					历史项目复购
				</Link>
			</div>

			<label className="block">
				<span className="text-[length:var(--text-mark)] text-brown">物料类型</span>
				<select
					className="mt-1 w-full border border-line bg-paper px-2 py-2 text-ink"
					value={materialType}
					onChange={(e) => {
						setMaterialType(e.target.value as MaterialType);
						setSelectedTemplateId(null);
					}}
				>
					{CUSTOM_START_MATERIALS.map((id) => (
						<option key={id} value={id}>
							{MATERIAL_TYPE_LABELS[id]}
						</option>
					))}
				</select>
			</label>

			<div className="grid gap-3 sm:grid-cols-2">
				<label className="block">
					<span className="text-[length:var(--text-mark)] text-brown">品牌名</span>
					<input
						className="mt-1 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={brandName}
						onChange={(e) => setBrandName(e.target.value)}
					/>
				</label>
				<label className="block">
					<span className="text-[length:var(--text-mark)] text-brown">款号</span>
					<input
						className="mt-1 w-full border border-line bg-paper px-2 py-1 text-ink"
						value={styleCode}
						onChange={(e) => setStyleCode(e.target.value)}
					/>
				</label>
			</div>

			{tab === "template" ? (
				<div className="space-y-4">
					<div className="space-y-2" data-custom-template-picker>
						<div className="flex items-baseline justify-between gap-2">
							<span className="text-[length:var(--text-mark)] text-brown">
								选择已发布空白标模板
							</span>
							<Link
								to="/styles"
								className="text-[length:var(--text-mark)] text-brown underline hover:text-brick"
							>
								前往样式库筛选 →
							</Link>
						</div>
						{loadingTemplates ? (
							<p className="border border-dashed border-line bg-paper p-3 text-[length:var(--text-mark)] text-brown">
								正在加载空白标模板…
							</p>
						) : matchingTemplates.length === 0 ? (
							<p className="border border-dashed border-ochre/60 bg-ai/20 p-3 text-[length:var(--text-mark)] text-brown">
								当前物料类型暂无已发布空白标模板，请先在后台发布模板或切换「上传已有文件」。
							</p>
						) : (
							<div className="grid gap-2 sm:grid-cols-2">
								{matchingTemplates.map((tpl) => {
									const active = selectedTemplate?.id === tpl.id;
									return (
										<button
											key={tpl.id}
											type="button"
											onClick={() => setSelectedTemplateId(tpl.id)}
											className={`cursor-pointer rounded-[var(--radius-sm)] border p-2.5 text-left transition-colors ${
												active
													? "border-brick bg-brick/5"
													: "border-line bg-paper hover:border-brown"
											}`}
										>
											<span className="block truncate text-[length:var(--text-meta)] font-medium text-ink">
												{tpl.name}
											</span>
											<span className="mt-0.5 block truncate text-[length:var(--text-mark)] text-brown">
												{tpl.defaultMaterial} · {tpl.defaultSize} · {tpl.defaultFold}
											</span>
										</button>
									);
								})}
							</div>
						)}
					</div>

					<label className="block max-w-xs">
						<span className="text-[length:var(--text-mark)] text-brown">
							数量（pcs，起订 {moq}）
						</span>
						<input
							type="number"
							min={moq}
							step={10}
							className="mt-1 w-full border border-line bg-paper px-2 py-1 text-ink tabular-nums"
							value={effectiveQty}
							onChange={(e) => setQuantity(Math.max(moq, Number(e.target.value) || moq))}
						/>
					</label>
				</div>
			) : (
				<div className="space-y-3">
					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">
							选择本地文件（PNG / JPEG / PDF）
						</span>
						<input
							type="file"
							accept="image/png,image/jpeg,application/pdf"
							className="mt-1 block w-full border border-line bg-paper px-2 py-1.5 text-[length:var(--text-mark)] text-ink"
							onChange={(e) => {
								const file = e.target.files?.[0] ?? null;
								setSelectedFile(file);
								if (file) setFileName(file.name);
							}}
						/>
					</label>
					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">
							文件名（未选文件时用于创建识别草稿）
						</span>
						<input
							className="mt-1 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={fileName}
							onChange={(e) => {
								setFileName(e.target.value);
								setSelectedFile(null);
							}}
						/>
					</label>
					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">文件用途</span>
						<select
							className="mt-1 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={uploadKind}
							onChange={(e) => setUploadKind(e.target.value as UploadFileKind)}
						>
							<option value="logo">Logo</option>
							<option value="reference_image">参考图</option>
							<option value="legacy_label">旧标签 / PDF</option>
						</select>
					</label>
					<p className="text-[length:var(--text-meta)] text-brown">
						主唛上传 PNG / JPEG 会直接同步到画板 Logo；识别结果为占位提示，进入画板后请核对确认。
					</p>
				</div>
			)}

			{tab === "template" ? (
				<div className="space-y-1.5 rounded-[var(--radius-sm)] border border-line bg-linen/30 p-3 text-[length:var(--text-mark)]">
					<p className="font-medium text-ink">锁定规格（只读）</p>
					{loadingTemplates || loadingDetail ? (
						<p className="text-brown" data-custom-quote-loading="">
							加载模板报价…
						</p>
					) : !selectedTemplate ? (
						<p className="text-brown">当前物料类型暂无可用模板。</p>
					) : (
						<>
							<dl className="grid gap-x-4 gap-y-1 text-brown sm:grid-cols-2">
								<div>
									<dt className="inline">成品尺寸：</dt>
									<dd className="inline tabular-nums text-ink">
										{previewParams.finishedWidthMm} × {previewParams.finishedHeightMm} mm
									</dd>
								</div>
								<div>
									<dt className="inline">材质：</dt>
									<dd className="inline text-ink">{previewParams.material || selectedTemplate.defaultMaterial || "—"}</dd>
								</div>
								<div>
									<dt className="inline">折叠方式：</dt>
									<dd className="inline text-ink">{WOVEN_FOLD_LABELS[lockedFold]}</dd>
								</div>
								<div>
									<dt className="inline">固定方式：</dt>
									<dd className="inline text-ink">{FIX_METHOD_LABELS[lockedFix]}</dd>
								</div>
								<div>
									<dt className="inline">安装位置：</dt>
									<dd className="inline text-ink">{INSTALL_PLACEMENT_LABELS[lockedInstall]}</dd>
								</div>
								<div>
									<dt className="inline">缝份 / 起订量：</dt>
									<dd className="inline tabular-nums text-ink">
										{previewParams.seamAllowanceMm ?? 0} mm · MOQ {moq} pcs
									</dd>
								</div>
							</dl>
							<p className="text-[11px] text-brown/85">
								折位、固定方式与成品尺寸由标准模板统一设置，确保生产对齐。
							</p>
							<p className="border-t border-dashed border-line pt-1 text-brown">
								参考单价{" "}
								<span data-custom-unit-price="" className="tabular-nums text-ink">
									{formatUsd(liveQuote.line.unitCents)} / pc
								</span>
								（阶梯 {liveQuote.line.tierLabel}） · 预计总价{" "}
								<span data-custom-total="" className="font-medium tabular-nums text-brick">
									{formatUsd(liveQuote.quote.projectTotalCents)}
								</span>
							</p>
						</>
					)}
				</div>
			) : null}

			<button
				type="button"
				disabled={submitting || (tab === "template" && !selectedTemplate)}
				className="w-full cursor-pointer rounded-[var(--radius-sm)] border border-ink bg-paper px-4 py-2 font-medium text-ink disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
				onClick={() =>
					void (tab === "template" ? startFromTemplate() : startFromUpload())
				}
			>
				{submitting ? "创建中…" : "生成画板并进入设计"}
			</button>

			{error ? <p className="text-ochre">{error}</p> : null}
		</section>
	);
}