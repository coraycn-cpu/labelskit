import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { MaterialType } from "../../shared/catalog";
import {
	CUSTOM_START_MATERIALS,
	MATERIAL_TYPE_LABELS,
	buildCustomItemParams,
	schemaForCustomStart,
} from "../../shared/custom-defaults";
import { applyItemParamPatch } from "../../shared/item-params";
import type { DesignItemParams } from "../../shared/design";
import type { UploadFileKind } from "../../shared/upload-source";
import {
	createProjectFromCustom,
	createProjectFromUpload,
	explainProjectError,
} from "../lib/projects-api";

type StartTab = "params" | "upload";

export function CustomStartPage() {
	const navigate = useNavigate();
	const [tab, setTab] = useState<StartTab>("params");
	const [materialType, setMaterialType] =
		useState<MaterialType>("single_end_care_label");
	const [brandName, setBrandName] = useState("YOUR BRAND");
	const [styleCode, setStyleCode] = useState("CUSTOM-001");
	const [draft, setDraft] = useState<Partial<DesignItemParams>>({});
	const [fileName, setFileName] = useState("care-label-reference.pdf");
	const [uploadKind, setUploadKind] = useState<UploadFileKind>("legacy_label");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const schema = schemaForCustomStart(materialType);
	const previewParams = useMemo(
		() => buildCustomItemParams(materialType, draft),
		[materialType, draft],
	);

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
			const result = await createProjectFromUpload({
				materialType,
				fileName,
				mimeType: fileName.toLowerCase().endsWith(".pdf")
					? "application/pdf"
					: "image/png",
				kind: uploadKind,
				projectContext: { brandName, styleCode },
			});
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
					不选模板也可生成带外框、折线、安全区、车缝位与初始报价的参数先行画板；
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
							文件名（模拟上传）
						</span>
						<input
							className="mt-1 w-full border border-line bg-paper px-2 py-1 text-ink"
							value={fileName}
							onChange={(e) => setFileName(e.target.value)}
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
						识别结果为 mock；进入画板后须勾选确认，原上传文件不会作为可生产文件。
					</p>
				</div>
			)}

			<div className="rounded-[var(--radius-sm)] border border-line bg-linen/30 p-3 text-[length:var(--text-mark)]">
				<p className="text-ink">画板预览参数</p>
				<p>
					成品 {previewParams.finishedWidthMm} × {previewParams.finishedHeightMm}{" "}
					mm · 展开 {previewParams.expandedWidthMm} ×{" "}
					{previewParams.expandedHeightMm} mm
				</p>
				<p>
					折法 {previewParams.foldMethod} · 车缝 {previewParams.sewPlacement} · 数量{" "}
					{previewParams.quantity} pcs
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