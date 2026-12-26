import { useEffect, useState } from "react";
import { physicalCaseAssetKeyFromSpec } from "../../../shared/blank-label";
import {
	applySampleAnalysis,
	detectSampleReferenceMismatch,
	extractSampleAssetFileName,
	sampleFabricLabel,
	sampleFindingDisplay,
	sampleReferenceIconOptions,
	SAMPLE_FINDING_LABELS,
	SAMPLE_TEXT_LIMIT,
	type SampleAnalysisResult,
	type SampleDraftGuard,
	type SampleFindingKey,
	type SampleReference,
} from "../../../shared/sample-analysis";
import { resolveWovenTaxonomyFromSpec } from "../../../shared/sewing-spec";
import type { ProductTemplateRecord } from "../../../shared/template-admin";
import { FIX_METHOD_LABELS, INSTALL_PLACEMENT_LABELS, LABEL_KIND_LABELS, WOVEN_FOLD_LABELS } from "../../../shared/woven-taxonomy";
import { analyzeAdminBlankLabelSample, explainAdminError, fetchAdminBlankLabelSamplePreview } from "../../lib/admin-api";

const findingKeys = Object.keys(SAMPLE_FINDING_LABELS) as SampleFindingKey[];
const sourceLabels = { visible: "图中可见", ocr: "图中文字 / 标注", inferred: "推断，需核对" } as const;
const buttonClass = "cursor-pointer rounded-[var(--radius-sm)] border border-line bg-paper px-3 py-1.5 text-[length:var(--text-mark)] text-brown hover:border-brown disabled:opacity-50";

function currentValue(key: SampleFindingKey, template: ProductTemplateRecord): string {
	const spec = template.sewingSpec;
	const taxonomy = resolveWovenTaxonomyFromSpec(template.materialType, spec);
	switch (key) {
		case "labelKind": return LABEL_KIND_LABELS[taxonomy.labelKind];
		case "material": return template.defaultMaterial;
		case "wovenFoldMethod": return WOVEN_FOLD_LABELS[taxonomy.wovenFoldMethod];
		case "fixMethod": return FIX_METHOD_LABELS[taxonomy.fixMethod];
		case "installPlacement": return INSTALL_PLACEMENT_LABELS[taxonomy.installPlacement];
		case "printedText": return spec.sampleReference?.printedText ?? "";
		case "composition": return spec.sampleReference?.composition ?? "";
		case "iconIds": return (spec.sampleReference?.iconIds ?? []).map(
			(id) => sampleReferenceIconOptions("care").find((icon) => icon.id === id)?.label ?? id,
		).join("、");
		default: return spec[key] == null ? "" : `${spec[key]} mm`;
	}
}

interface Props {
	template: ProductTemplateRecord;
	busy: boolean;
	onUpload: (file: File) => void;
	onRemove?: () => void;
	duplicateFileTemplates?: string[];
	stepLabel?: string;
	onApply: (patch: Partial<ProductTemplateRecord>, guard: SampleDraftGuard) => void;
}

export function BlankLabelSamplePanel({
	template,
	busy,
	onUpload,
	onRemove,
	duplicateFileTemplates,
	stepLabel = "01 · 实物案例图与 AI 识别",
	onApply,
}: Props) {
	const [loading, setLoading] = useState(false);
	const [result, setResult] = useState<SampleAnalysisResult | null>(null);
	const [notice, setNotice] = useState("");
	const [preview, setPreview] = useState<string | null>(null);
	const [previewError, setPreviewError] = useState("");
	const assetKey = physicalCaseAssetKeyFromSpec(template.sewingSpec);
	const assetFileName = extractSampleAssetFileName(assetKey);
	const isDraft = template.status === "draft";
	const taxonomy = resolveWovenTaxonomyFromSpec(template.materialType, template.sewingSpec);
	const reference = template.sewingSpec.sampleReference;
	const staleReference = Boolean(reference && reference.assetKey !== assetKey);
	const mismatchWarning = detectSampleReferenceMismatch(taxonomy.labelKind, reference);
	const fabric = sampleFabricLabel(reference?.composition);

	useEffect(() => {
		if (!assetKey) return;
		const controller = new AbortController();
		let url: string | undefined;
		void fetchAdminBlankLabelSamplePreview(template.id, assetKey, controller.signal).then((blob) => {
			if (controller.signal.aborted) return;
			url = URL.createObjectURL(blob);
			setPreview(url);
		}).catch((error: unknown) => {
			if (!controller.signal.aborted) {
				setPreviewError(explainAdminError(error instanceof Error ? error.message : "sample_image_missing"));
			}
		});
		return () => {
			controller.abort();
			if (url) URL.revokeObjectURL(url);
		};
	}, [assetKey, template.id]);

	async function analyze() {
		if (!assetKey || loading || busy || !isDraft) return;
		setLoading(true);
		setResult(null);
		setNotice("正在解析实样图…");
		try {
			const next = await analyzeAdminBlankLabelSample(template.id, assetKey, taxonomy);
			setResult(next);
			setNotice(Object.keys(next.findings).length
				? "请比对下列结果。未确认前，表单不会修改。"
				: "没有识别到可填结果。可换清晰图片重试，或继续手工录入。");
		} catch (error) {
			setNotice(error instanceof TypeError
				? "网络连接失败，可重试或继续手工填写。"
				: explainAdminError(error instanceof Error ? error.message : "sample_ai_failed"));
		} finally {
			setLoading(false);
		}
	}

	function editReference(patch: Partial<SampleReference>, replace = false) {
		if (!assetKey || !isDraft || (staleReference && !replace)) return;
		onApply({
			sewingSpec: {
				...template.sewingSpec,
				sampleReference: { ...(replace ? undefined : reference), ...patch, assetKey },
			},
		}, { assetKey, templateUpdatedAt: template.updatedAt });
	}

	const resultKeys = result ? findingKeys.filter((key) => result.findings[key]) : [];
	const resultPatch = result && resultKeys.length ? applySampleAnalysis(template, result) : null;
	const outdated = Boolean(result && resultPatch && (
		result.assetKey !== assetKey || result.templateUpdatedAt !== template.updatedAt ||
		resultPatch.materialType !== result.targetMaterialType
	));

	return (
		<section
			className="space-y-3 rounded-[var(--radius-sm)] border border-line bg-linen/20 p-4"
			aria-label="实物案例图与 AI 解析"
		>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h2 className="text-[length:var(--text-mark)] font-medium text-ochre">
					{stepLabel}
				</h2>
				<span
					className={`rounded-[var(--radius-sm)] border px-2 py-0.5 text-[11px] ${
						mismatchWarning
							? "border-brick/50 bg-brick/10 text-brick"
							: assetKey
								? "border-moss/40 bg-moss/10 text-moss"
								: "border-ochre/40 bg-ai text-ochre"
					}`}
				>
					{mismatchWarning ? "实图与标种不符" : assetKey ? "已上传实图" : "缺实图（发布必填）"}
				</span>
			</div>
			<p className="text-[length:var(--text-mark)] text-brown">
				发布后详情与画板会展示参考图；它不是画布图层或生产稿。发布检查要求已上传。
			</p>
			{mismatchWarning ? (
				<p
					role="alert"
					data-sample-kind-mismatch=""
					className="rounded-[var(--radius-sm)] border border-brick/40 bg-paper px-3 py-2 text-[length:var(--text-mark)] text-brick"
				>
					{mismatchWarning}
				</p>
			) : null}
			{duplicateFileTemplates && duplicateFileTemplates.length > 0 ? (
				<p
					role="status"
					data-sample-duplicate-warning=""
					className="rounded-[var(--radius-sm)] border border-ochre/40 bg-ai px-3 py-2 text-[length:var(--text-mark)] text-brown"
				>
					提醒：以下模板使用了相同文件名的实物案例图（{duplicateFileTemplates.join("、")}），请确认没有误传重复图片。
				</p>
			) : null}
			<div className="flex flex-wrap items-start gap-4">
				{preview ? (
					<div className="space-y-1">
						<img
							src={preview}
							alt="实物案例"
							onError={() => setPreviewError("无法预览此图片，可重新上传 JPG 或 PNG。")}
							className="max-h-40 rounded-[var(--radius-sm)] border border-line bg-paper object-contain"
						/>
						{assetFileName ? (
							<p
								data-sample-file-name=""
								className="max-w-[14rem] truncate text-[11px] text-brown"
								title={assetFileName}
							>
								文件：{assetFileName}
							</p>
						) : null}
					</div>
				) : (
					<div className="flex h-24 w-32 items-center justify-center rounded-[var(--radius-sm)] border border-dashed border-line bg-paper px-2 text-center text-[length:var(--text-mark)] text-ochre">
						{assetKey ? (!previewError ? "加载实物图…" : "预览失败") : "尚未上传"}
					</div>
				)}
				<div className="min-w-0 flex-1 space-y-2">
					{previewError && <p role="status" className="text-sm text-brown">{previewError}</p>}
					<div className="flex flex-wrap gap-2">
						<label className={`inline-flex ${buttonClass}`}>
							{assetKey ? "更换图片" : "上传实物案例"}
							<input type="file" accept="image/*" className="sr-only" disabled={busy || loading}
								onChange={(e) => {
									const file = e.target.files?.[0];
									e.target.value = "";
									if (file) onUpload(file);
								}} />
						</label>
						{assetKey && onRemove && isDraft ? (
							<button
								type="button"
								className="cursor-pointer rounded-[var(--radius-sm)] border border-brick/40 bg-paper px-3 py-1.5 text-[length:var(--text-mark)] text-brick hover:bg-brick/5 disabled:opacity-50"
								disabled={busy || loading}
								onClick={() => {
									if (window.confirm("移除当前实物案例图并清空关联的样片参考记录？")) {
										onRemove();
									}
								}}
							>
								移除图片
							</button>
						) : null}
						{isDraft && (
							<button type="button" className={buttonClass} disabled={!assetKey || busy || loading}
								onClick={() => void analyze()}>
								{loading ? "正在解析…" : result || notice ? "重新解析" : "AI 自动解析"}
							</button>
						)}
					</div>
					{isDraft ? (
						<p className="text-[length:var(--text-meta)] text-brown">
							AI 支持 4 MB 以内 JPG / PNG。没有明确毫米标注、折位被遮挡或未拍到成衣安装位置时，请人工核对；不以标签外观判断成衣纤维成分。
						</p>
					) : (
						<p className="text-[length:var(--text-meta)] text-brown">
							当前模板已发布：可直接更换图片；如需移除图片或使用「AI 自动解析」，请先点击顶部「下架」转为草稿。
						</p>
					)}
				</div>
			</div>
			{notice && <p role="status" className="text-sm text-brown">{notice}</p>}
			{result && resultPatch && (
				<div className="space-y-2 border border-line bg-paper p-3 text-sm text-ink">
					<h3>解析建议 · 待确认</h3>
					<dl className="grid gap-2 sm:grid-cols-2">
						{resultKeys.map((key) => (
							<div key={key} className="border-t border-line pt-1">
								<dt>{SAMPLE_FINDING_LABELS[key]} · {sourceLabels[result.findings[key]!.source]}</dt>
								<dd className="whitespace-pre-wrap break-words">建议：{sampleFindingDisplay(key, result.findings)}</dd>
								<dd className="whitespace-pre-wrap break-words text-brown">当前：{currentValue(key, template) || "未填"}</dd>
							</div>
						))}
					</dl>
					{resultPatch.defaultSewPlacement !== undefined && (
						<p className="text-brown">原有默认车缝位置文案「{template.defaultSewPlacement || "未填"}」将同步为「{resultPatch.defaultSewPlacement}」。</p>
					)}
					{result.findings.installPlacement && resultPatch.defaultSewPlacement === undefined && (
						<p className="text-brown">保留已有车缝备注，请核对它和建议安装位置是否一致。</p>
					)}
					<p className="text-brown">
						未识别或不适用（不填）：{findingKeys.filter((key) => !result.findings[key]).map((key) => SAMPLE_FINDING_LABELS[key]).join("、") || "无"}。
					</p>
					<p className="text-brown">
						未出现在建议中的尺寸、折叠、固定和安装位置不会写成识别结果。表单里若仍有数值，那是原值或新建默认值，发布前须人工确认。
					</p>
					{result.findings.labelKind && result.findings.labelKind.value !== taxonomy.labelKind &&
						!result.findings.finishedWidthMm && !result.findings.finishedHeightMm && (
						<p className="text-brown">
							标种建议与当前不同。成品尺寸未从照片读出，确认后仍会保留原尺寸，请按新标种重新填写。
						</p>
					)}
					<p className="text-brown">确认会替换上列字段，包括已有手填值；仍可修改，不会保存或发布。</p>
					{staleReference && (result.findings.printedText || result.findings.composition || result.findings.iconIds) && (
						<p className="text-brown">这次的文字或图标将替换旧图的参考记录。</p>
					)}
					{outdated && <p role="status">图片、存档或缝制类型已变更，请重新解析后确认。</p>}
					<button type="button" className={buttonClass} disabled={busy || outdated || !isDraft}
						onClick={() => {
							onApply(resultPatch, { assetKey: result.assetKey, templateUpdatedAt: result.templateUpdatedAt });
							setResult(null);
							setNotice("建议已填入表单，尚未保存。未识别字段仍是原值或新建默认值，不是这次识别结果，请人工确认后再保存草稿。");
						}}>
						确认并填入草稿
					</button>
					<button type="button" className={`ml-2 ${buttonClass}`} onClick={() => {
						setResult(null);
						setNotice("已忽略建议，表单未修改。");
					}}>忽略建议</button>
				</div>
			)}
			{assetKey && (isDraft || reference) && (
				<fieldset disabled={busy || !isDraft || staleReference} className="space-y-2 border-t border-line pt-3">
					<legend className="text-sm text-ink">样片内容参考（不写入画布）</legend>
					{staleReference && <p className="text-sm text-brown">以下记录属于上一张图片，不作为当前图的解析结果。</p>}
					<label className="block text-sm text-brown">
						可见印字
						<textarea rows={2} className="block w-full border border-line bg-paper px-2 py-1 text-ink"
							maxLength={SAMPLE_TEXT_LIMIT} value={reference?.printedText ?? ""}
							onChange={(e) => editReference({ printedText: e.target.value })} />
					</label>
					<label className="block text-sm text-brown">
						印刷面料成分
						<input className="block w-full border border-line bg-paper px-2 py-1 text-ink"
							maxLength={SAMPLE_TEXT_LIMIT} value={reference?.composition ?? ""}
							onChange={(e) => editReference({ composition: e.target.value })} />
					</label>
					{fabric && <p className="text-sm text-brown">匹配面料预设：{fabric}（依据印字，不验证真实面料）。</p>}
					<label className="block text-sm text-brown">
						可见图标（按住 Ctrl 或 ⌘ 多选）
						<select multiple size={4} className="block w-full border border-line bg-paper px-2 py-1 text-ink"
							value={reference?.iconIds ?? []}
							onChange={(e) => editReference({ iconIds: Array.from(e.target.selectedOptions, (option) => option.value).slice(0, 30) })}>
							{sampleReferenceIconOptions(taxonomy.labelKind).map((icon) => (
								<option key={icon.id} value={icon.id}>{icon.label}</option>
							))}
						</select>
					</label>
				</fieldset>
			)}
			{staleReference && isDraft && assetKey && (
				<button type="button" className={buttonClass} disabled={busy}
					onClick={() => editReference({}, true)}>清空旧记录，为当前图片填写</button>
			)}
		</section>
	);
}
