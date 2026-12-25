import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { isMainLabelType, type MaterialType } from "../../shared/catalog";
import {
	CUSTOM_START_MATERIALS,
	MATERIAL_TYPE_LABELS,
	buildCustomItemParams,
	schemaForCustomStart,
} from "../../shared/custom-defaults";
import { DEFAULT_ITEM_CONTENT } from "../../shared/item-content";
import { primaryLogoImageParamKey } from "../../shared/item-definition";
import { applyItemParamPatch } from "../../shared/item-params";
import type { MaterialRecord } from "../../shared/materials";
import { getCodeProductTypeSpec } from "../../shared/product-types";
import {
	computeItemQuoteLine,
	computeProjectQuote,
	formatUsd,
} from "../../shared/quote";
import type { DesignItemParams } from "../../shared/design";
import type { UploadFileKind } from "../../shared/upload-source";
import {
	applyBrandDraftToProject,
	loadBrandDraft,
} from "../lib/brand-draft";
import { fetchCatalogMaterials } from "../lib/catalog-api";
import {
	createProjectFromCustom,
	createProjectFromUpload,
	explainProjectError,
	patchDesignItemParams,
	uploadParamImage,
} from "../lib/projects-api";

type StartTab = "params" | "upload";

export function CustomStartPage() {
	const navigate = useNavigate();
	const savedDraft = useMemo(() => loadBrandDraft(), []);
	const [tab, setTab] = useState<StartTab>("params");
	const [materialType, setMaterialType] =
		useState<MaterialType>("single_end_care_label");
	const [brandName, setBrandName] = useState(
		() => savedDraft.brandName.trim() || "YOUR BRAND",
	);
	const [styleCode, setStyleCode] = useState("CUSTOM-001");
	const [draft, setDraft] = useState<Partial<DesignItemParams>>({});
	const [catalogMaterials, setCatalogMaterials] = useState<MaterialRecord[]>([]);
	const [fileName, setFileName] = useState("care-label-reference.pdf");
	const [selectedFile, setSelectedFile] = useState<File | null>(null);
	const [uploadKind, setUploadKind] = useState<UploadFileKind>("legacy_label");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		void fetchCatalogMaterials()
			.then((res) => {
				if (!cancelled) setCatalogMaterials(res.materials);
			})
			.catch(() => {
				/* 无后台材料时回退 schema 预设 */
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const schema = schemaForCustomStart(materialType);
	const compatibleMaterials = useMemo(() => {
		const filtered = catalogMaterials.filter(
			(m) =>
				m.compatibleProductTypes.length === 0 ||
				m.compatibleProductTypes.includes(materialType),
		);
		return filtered.length > 0 ? filtered : catalogMaterials;
	}, [catalogMaterials, materialType]);
	const previewParams = useMemo(
		() => buildCustomItemParams(materialType, draft),
		[materialType, draft],
	);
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
				source: "custom",
				materialType,
				name: MATERIAL_TYPE_LABELS[materialType] ?? materialType,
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
				name: MATERIAL_TYPE_LABELS[materialType] ?? materialType,
				params: confirmedParams,
			});
		return { quote, line };
	}, [materialType, previewParams]);

	function patchDraft(partial: Partial<DesignItemParams>) {
		setDraft((prev) => {
			const merged = { ...buildCustomItemParams(materialType, prev), ...partial };
			return applyItemParamPatch(merged, partial);
		});
	}

	async function startFromParams() {
		setSubmitting(true);
		setError(null);
		try {
			const result = await createProjectFromCustom({
				materialType,
				projectContext: {
					brandName,
					styleCode,
					targetLanguages: ["English"],
				},
				itemParams: draft,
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
					自定义开始
				</p>
				<h1 className="font-display text-[length:var(--text-hero)]">
					从参数或上传开始
				</h1>
				<p className="mt-2 max-w-xl text-[length:var(--text-body)] text-brown">
					不选空白标也可生成带外框、折线示意、车缝位与初始报价的参数先行画板；
					与样式库进入共用同一套 DesignProject / DesignItem。
				</p>
			</div>

			<div className="flex gap-2">
				<button
					type="button"
					className={`rounded-[var(--radius-sm)] border px-3 py-1.5 ${
						tab === "params"
							? "border-ink bg-paper text-ink"
							: "border-line text-brown"
					}`}
					onClick={() => setTab("params")}
				>
					自定义参数
				</button>
				<button
					type="button"
					className={`rounded-[var(--radius-sm)] border px-3 py-1.5 ${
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
						setDraft({});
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

			{tab === "params" ? (
				<dl className="grid gap-3 sm:grid-cols-2">
					{schema.fields.map((field) => {
						const key = field.key as keyof DesignItemParams;
						if (
							key !== "material" &&
							key !== "finishedWidthMm" &&
							key !== "finishedHeightMm" &&
							key !== "foldMethod" &&
							key !== "process" &&
							key !== "sewPlacement" &&
							key !== "quantity"
						) {
							return null;
						}
						const value = previewParams[key];
						if (key === "material" && compatibleMaterials.length > 0) {
							const activeMat = compatibleMaterials.find(
								(m) =>
									(previewParams.materialId &&
										m.id === previewParams.materialId) ||
									m.name === String(value ?? ""),
							);
							return (
								<div key={field.key}>
									<dt className="text-[length:var(--text-mark)] text-brown">
										{field.label}
									</dt>
									<dd>
										<select
											className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
											value={activeMat?.id ?? compatibleMaterials[0].id}
											onChange={(e) => {
												const picked = compatibleMaterials.find(
													(m) => m.id === e.target.value,
												);
												if (picked) {
													patchDraft({
														material: picked.name,
														materialId: picked.id,
													});
												}
											}}
										>
											{compatibleMaterials.map((m) => (
												<option key={m.id} value={m.id}>
													{m.name}
												</option>
											))}
										</select>
									</dd>
								</div>
							);
						}
						return (
							<div key={field.key}>
								<dt className="text-[length:var(--text-mark)] text-brown">
									{field.label}
								</dt>
								<dd>
									{field.type === "select" ? (
										<select
											className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
											value={String(value ?? "")}
											onChange={(e) =>
												patchDraft({ [key]: e.target.value } as Partial<DesignItemParams>)
											}
										>
											{field.options?.map((o) => (
												<option key={o.value} value={o.value}>
													{o.label}
												</option>
											))}
										</select>
									) : field.type === "number" ? (
										<input
											type="number"
											className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
											value={Number(value)}
											min={field.min}
											max={field.max}
											onChange={(e) =>
												patchDraft({
													[key]: Number(e.target.value),
												} as Partial<DesignItemParams>)
											}
										/>
									) : (
										<input
											className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
											value={String(value ?? "")}
											onChange={(e) =>
												patchDraft({ [key]: e.target.value } as Partial<DesignItemParams>)
											}
										/>
									)}
								</dd>
							</div>
						);
					})}
				</dl>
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

			<div className="space-y-1 rounded-[var(--radius-sm)] border border-line bg-linen/30 p-3 text-[length:var(--text-mark)]">
				<p className="font-medium text-ink">画板预览参数</p>
				<p>
					成品 {previewParams.finishedWidthMm} × {previewParams.finishedHeightMm}{" "}
					mm · 展开 {previewParams.expandedWidthMm} ×{" "}
					{previewParams.expandedHeightMm} mm
				</p>
				<p>
					折法 {previewParams.foldMethod} · 车缝 {previewParams.sewPlacement} · 数量{" "}
					{previewParams.quantity} pcs
				</p>
				<p className="border-t border-dashed border-line pt-1 text-brown">
					参考单价{" "}
					<span className="tabular-nums text-ink">
						{formatUsd(liveQuote.line.unitCents)} / pc
					</span>
					（阶梯 {liveQuote.line.tierLabel}） · 预计总价{" "}
					<span data-custom-total className="font-medium tabular-nums text-brick">
						{formatUsd(liveQuote.quote.projectTotalCents)}
					</span>
				</p>
			</div>

			<button
				type="button"
				disabled={submitting}
				className="w-full rounded-[var(--radius-sm)] border border-ink bg-paper px-4 py-2 font-medium text-ink disabled:opacity-50 sm:w-auto"
				onClick={() =>
					void (tab === "params" ? startFromParams() : startFromUpload())
				}
			>
				{submitting ? "创建中…" : "生成基础画板并进入设计"}
			</button>

			{error ? <p className="text-ochre">{error}</p> : null}
		</section>
	);
}