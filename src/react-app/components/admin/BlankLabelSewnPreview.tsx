import { useState } from "react";
import type { StylePreview } from "../../../shared/catalog";
import type { ProductTemplateRecord } from "../../../shared/template-admin";
import { resolveBlankLabelFacePreview } from "../../../shared/blank-label-face-preview";
import {
	buildBlankLabelPreview,
	installMarker,
	resolveSchematicFaceLayout,
} from "../../../shared/blank-label-preview";
import { computeSewGuideGeometryMm } from "../../../shared/sew-guide-geometry";
import {
	FIX_METHOD_LABELS,
	INSTALL_PLACEMENT_LABELS,
	WOVEN_FOLD_LABELS,
	foldFixPairHint,
	isRecommendedFix,
	isWeakRecommendedFix,
} from "../../../shared/woven-taxonomy";
import { GuideLegend } from "../GuideLegend";
import { LabelFacePreviewDisplay } from "../LabelFacePreviewDisplay";
import { SewGuideOverlaySvg } from "../SewGuideOverlaySvg";

const sewnLabelTone: Record<StylePreview["tone"], string> = {
	paper: "border-brown/60 bg-paper text-ink",
	ink: "border-paper/35 bg-ink text-paper",
	linen: "border-brown/50 bg-linen text-brown",
	moss: "border-paper/35 bg-moss text-paper",
	ochre: "border-paper/35 bg-ochre text-paper",
};

interface BlankLabelSewnPreviewProps {
	template: ProductTemplateRecord;
	materialTextureUrl?: string;
}

/** 后台空白标「实缝效果」：严格按成品毫米宽高比绘制，复用 SewGuideOverlaySvg 单一几何源。 */
export function BlankLabelSewnPreview({
	template,
	materialTextureUrl,
}: BlankLabelSewnPreviewProps) {
	const [showSewGuides, setShowSewGuides] = useState(false);
	const model = buildBlankLabelPreview(template);
	const face = resolveBlankLabelFacePreview(
		template.materialType,
		template.preview?.brandMark ?? template.name,
		template.sewingSpec,
		template.preview,
	);
	const faceLayout = resolveSchematicFaceLayout(
		template.materialType,
		template.sewingSpec,
		model,
	);
	const sewGeom = computeSewGuideGeometryMm({
		widthMm: model.widthMm,
		heightMm: model.heightMm,
		fixMethod: model.fix,
		foldBackMm: model.foldBackMm,
		seamAllowanceMm: model.seamAllowanceMm,
	});
	const tone = template.preview?.tone ?? "paper";
	const dark = tone === "ink" || tone === "moss" || tone === "ochre";
	const maxDim = Math.max(model.widthMm, model.heightMm, 1);
	const minDim = Math.max(1, Math.min(model.widthMm, model.heightMm));
	let scale = Math.min(4.5, 220 / maxDim);
	if (minDim * scale < 18) {
		scale = Math.min(18 / minDim, 260 / maxDim);
	}
	const pixelW = Math.round(model.widthMm * scale * 10) / 10;
	const pixelH = Math.round(model.heightMm * scale * 10) / 10;
	const marker = installMarker(model.install);
	const hint = foldFixPairHint(model.fold, model.fix);
	const tier = isRecommendedFix(model.fold, model.fix)
		? "常见搭配"
		: isWeakRecommendedFix(model.fold, model.fix)
			? "较少见"
			: "不常见组合";

	return (
		<div
			className="space-y-2 rounded-[var(--radius-sm)] border border-line bg-paper p-3"
			data-admin-sewn-wrapper=""
		>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="text-[length:var(--text-mark)] text-brown">
					{WOVEN_FOLD_LABELS[model.fold]} · {FIX_METHOD_LABELS[model.fix]}
					<span className="ml-1 text-moss">· {tier}</span>
				</p>
				{sewGeom.edge !== "none" ? (
					<button
						type="button"
						data-admin-toggle-sew-guides=""
						aria-pressed={showSewGuides}
						title="在实缝效果中叠加缝份禁印区（默认关闭）"
						onClick={() => setShowSewGuides((v) => !v)}
						className={`cursor-pointer rounded-[var(--radius-sm)] border px-2 py-0.5 text-[length:var(--text-mark)] transition-colors ${
							showSewGuides
								? "border-brick bg-brick/10 text-brick"
								: "border-line bg-paper text-brown hover:border-brown"
						}`}
					>
						车缝位辅助
					</button>
				) : null}
			</div>
			{hint ? (
				<p className="text-[length:var(--text-meta)] text-brown">{hint}</p>
			) : null}
			<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_6.5rem]">
				<div className="flex min-h-[15rem] flex-col items-center justify-center rounded-[var(--radius-sm)] border border-line/70 bg-linen/45 p-4">
					<div
						data-admin-sewn-preview=""
						data-preview-tone={tone}
						data-width={String(model.widthMm)}
						data-height={String(model.heightMm)}
						data-fix={model.fix}
						data-fold={model.fold}
						data-printable={faceLayout.printable ? "true" : "false"}
						className={`relative isolate shrink-0 overflow-hidden border shadow-sm ${sewnLabelTone[tone]}`}
						style={{ width: pixelW, height: pixelH }}
					>
						{materialTextureUrl ? (
							<div
								aria-hidden
								className="pointer-events-none absolute inset-0"
								style={{
									backgroundImage: `url(${materialTextureUrl})`,
									backgroundSize: "cover",
									backgroundPosition: "center",
									mixBlendMode: dark ? "soft-light" : "multiply",
									opacity: dark ? 0.36 : 0.6,
								}}
							/>
						) : null}
						<SewGuideOverlaySvg
							geometry={sewGeom}
							widthMm={model.widthMm}
							heightMm={model.heightMm}
							pixelWidth={pixelW}
							pixelHeight={pixelH}
							darkSurface={dark}
							showSeamGuides={showSewGuides}
							zIndexClass="z-20"
						/>
						<div className="relative z-10 flex h-full w-full flex-col items-center justify-center px-2 text-center">
							{faceLayout.printable ? (
								<LabelFacePreviewDisplay
									materialType={template.materialType}
									face={face}
									dense={
										template.materialType === "single_end_care_label" ||
										template.materialType === "single_end_size_label" ||
										pixelH < 56
									}
								/>
							) : (
								<span className="rounded-xs bg-paper/90 px-1.5 py-0.5 text-[10px] font-medium text-brick">
									可印区不足
								</span>
							)}
						</div>
					</div>
					<p className="mt-2.5 text-center text-[length:var(--text-mark)] text-brown">
						成品 {model.widthMm}×{model.heightMm} mm · 按真实宽高比渲染
					</p>
				</div>
				<div className="flex flex-col items-center justify-center space-y-1">
					<svg
						viewBox="0 0 200 220"
						className="h-28 w-full text-brown"
						role="img"
						aria-label={`${INSTALL_PLACEMENT_LABELS[model.install]} 安装位置示意`}
					>
						<path
							d="M40 55 L100 30 L160 55 L175 85 L160 200 L40 200 L25 85 Z"
							fill="var(--color-paper)"
							stroke="currentColor"
							strokeWidth="2"
						/>
						<path
							d="M100 30 L100 95"
							stroke="currentColor"
							strokeWidth="1.5"
							strokeDasharray="4 4"
						/>
						<rect
							x={marker.x}
							y={marker.y}
							width={marker.w}
							height={marker.h}
							fill="var(--color-moss)"
							fillOpacity={0.35}
							stroke="var(--color-brick)"
						/>
					</svg>
					<p className="text-center text-[length:var(--text-mark)] text-brown">
						{INSTALL_PLACEMENT_LABELS[model.install]}
					</p>
				</div>
			</div>
			{!faceLayout.printable && faceLayout.reason ? (
				<p
					role="status"
					className="text-[length:var(--text-mark)] text-brick"
					data-admin-sewn-no-printable=""
				>
					{faceLayout.reason}
				</p>
			) : null}
			<p className="text-[length:var(--text-meta)] text-ink">{model.summary}</p>
			<GuideLegend
				compact
				keys={showSewGuides ? ["seam"] : ["stitch"]}
				className="pt-0.5"
			/>
		</div>
	);
}
