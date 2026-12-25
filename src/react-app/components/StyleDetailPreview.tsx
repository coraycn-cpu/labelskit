import { useState } from "react";
import type { DetailPreviewMode, StyleDetailPayload } from "../../shared/design";
import type { MaterialType, StyleFacePreview, StylePreview } from "../../shared/catalog";
import { GUIDE_COLORS } from "../../shared/guide-legend";
import {
	computeFoldGuideGeometryMm,
	computeSewGuideGeometryMm,
	resolveFixMethodForItem,
	resolveFoldMethodForItem,
} from "../../shared/sew-guide-geometry";
import { GuideLegend } from "./GuideLegend";
import { LabelFacePreviewDisplay } from "./LabelFacePreviewDisplay";
import { SewGuideOverlaySvg } from "./SewGuideOverlaySvg";
import { SwatchPreview } from "./SwatchPreview";

const tabs: { id: DetailPreviewMode; label: string }[] = [
	{ id: "flat", label: "实缝效果" },
	{ id: "fold", label: "展开规格" },
	{ id: "garment", label: "衣服实装" },
];

const detailLabelTone: Record<StylePreview["tone"], string> = {
	paper: "border-brown/60 bg-paper text-ink",
	ink: "border-paper/35 bg-ink text-paper",
	linen: "border-brown/50 bg-linen text-brown",
	moss: "border-paper/35 bg-moss text-paper",
	ochre: "border-paper/35 bg-ochre text-paper",
};

interface StyleDetailPreviewProps {
	preview: StylePreview;
	facePreview: StyleFacePreview;
	materialType: MaterialType;
	badge?: string;
	detail: StyleDetailPayload;
	materialTextureUrl?: string;
}

export function StyleDetailPreview({
	preview,
	facePreview,
	materialType,
	badge,
	detail,
	materialTextureUrl,
}: StyleDetailPreviewProps) {
	const [mode, setMode] = useState<DetailPreviewMode>("flat");
	const [showSewGuides, setShowSewGuides] = useState(false);
	const { itemDefaults, extras } = detail;
	const dark =
		preview.tone === "ink" ||
		preview.tone === "moss" ||
		preview.tone === "ochre";
	const previewHeightMm =
		mode === "fold"
			? itemDefaults.expandedHeightMm
			: itemDefaults.finishedHeightMm;
	const previewWidthMm = mode === "fold" ? itemDefaults.expandedWidthMm : itemDefaults.finishedWidthMm;
	const scale = Math.min(
		4.5,
		260 / Math.max(previewWidthMm, previewHeightMm, 1),
	);
	const w = previewWidthMm * scale;
	const h = previewHeightMm * scale;
	const fixMethod = resolveFixMethodForItem(
		materialType,
		itemDefaults.wovenTaxonomy?.fixMethod,
	);
	const foldMethod = resolveFoldMethodForItem(
		materialType,
		itemDefaults.wovenTaxonomy?.wovenFoldMethod,
		itemDefaults.foldMethod,
	);
	const sewGeom = computeSewGuideGeometryMm({
		widthMm: previewWidthMm,
		heightMm: previewHeightMm,
		fixMethod,
		foldBackMm: itemDefaults.foldBackMm,
		seamAllowanceMm: itemDefaults.seamAllowanceMm,
	});
	const foldGeom = computeFoldGuideGeometryMm({
		widthMm: previewWidthMm,
		heightMm: previewHeightMm,
		foldMethod,
		fixMethod,
		foldBackMm: itemDefaults.foldBackMm,
		expanded: mode === "fold",
	});

	return (
		<div className="space-y-3">
			{extras.wovenSpecSummary ? (
				<p className="rounded-[var(--radius-sm)] border border-line bg-linen/50 px-3 py-2 text-[length:var(--text-meta)] text-ink">
					{extras.wovenSpecSummary}
				</p>
			) : null}
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="font-display text-lg text-ink">样式预览</p>
				<div className="flex flex-wrap items-center gap-2">
					{mode === "flat" && sewGeom.edge !== "none" ? (
						<button
							type="button"
							data-detail-toggle-sew-guides
							aria-pressed={showSewGuides}
							title="在实缝效果中叠加车缝禁印区与车缝位辅助线（默认关闭）"
							onClick={() => setShowSewGuides((v) => !v)}
							className={`cursor-pointer rounded-[var(--radius-sm)] border px-2 py-1 text-[length:var(--text-mark)] transition-colors ${
								showSewGuides
									? "border-brick bg-brick/10 text-brick"
									: "border-line bg-paper text-brown hover:border-brown"
							}`}
						>
							车缝位辅助
						</button>
					) : null}
					<div className="flex gap-1 rounded-[var(--radius-sm)] border border-line p-0.5">
						{tabs.map((tab) => (
							<button
								key={tab.id}
								type="button"
								aria-pressed={mode === tab.id}
								onClick={() => setMode(tab.id)}
								className={`rounded-[var(--radius-sm)] px-2.5 py-1 text-[length:var(--text-mark)] ${
									mode === tab.id
										? "bg-brick text-paper"
										: "text-brown hover:bg-linen"
								}`}
							>
								{tab.label}
							</button>
						))}
					</div>
				</div>
			</div>

			<div className="relative min-h-[420px] border border-line bg-linen/40 p-6">
				{mode === "garment" ? (
					<GarmentPreview
						materialType={materialType}
						sewPlacement={itemDefaults.sewPlacement}
						labelW={w}
						labelH={h}
						preview={preview}
					/>
				) : (
					<div className="flex h-full min-h-[360px] flex-col items-center justify-center gap-10 pb-8 pt-4">
						<div
							data-detail-preview-surface=""
							data-preview-tone={preview.tone}
							className={`relative isolate shrink-0 overflow-hidden border-2 shadow-sm ${detailLabelTone[preview.tone]}`}
							style={{ width: w, height: h }}
						>
							{materialTextureUrl ? (
								<div
									data-detail-material-texture
									data-texture-url={materialTextureUrl}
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
							{mode === "fold" && foldGeom.lines.length > 0 ? (
								<svg
									viewBox={`0 0 ${Math.max(1, w)} ${Math.max(1, h)}`}
									preserveAspectRatio="none"
									className="pointer-events-none absolute inset-0 z-20 h-full w-full"
									aria-hidden
								>
									{foldGeom.lines.map((line, idx) => (
										<line
											key={`detail-fold-${line.kind}-${idx}`}
											data-detail-fold-line={line.kind}
											x1={line.x1 * scale}
											y1={line.y1 * scale}
											x2={line.x2 * scale}
											y2={line.y2 * scale}
											stroke={
												dark
													? GUIDE_COLORS.fold.strokeDark
													: GUIDE_COLORS.fold.stroke
											}
											strokeWidth={1.25}
											strokeDasharray={GUIDE_COLORS.fold.creaseDasharray}
										/>
									))}
								</svg>
							) : null}
							{mode === "fold" ? (
								<div
									className="pointer-events-none absolute z-10 border border-dashed"
									style={{
										left: Math.max(8, w * 0.08),
										top: Math.max(8, h * 0.06),
										right: Math.max(8, w * 0.08),
										bottom: Math.max(8, h * 0.06),
										borderColor: dark
											? GUIDE_COLORS.safeArea.strokeDark
											: GUIDE_COLORS.safeArea.stroke,
									}}
									aria-label="安全区"
								/>
							) : null}
							<SewGuideOverlaySvg
								geometry={sewGeom}
								widthMm={previewWidthMm}
								heightMm={previewHeightMm}
								pixelWidth={w}
								pixelHeight={h}
								darkSurface={dark}
								showSeamGuides={mode === "fold" ? true : showSewGuides}
								zIndexClass="z-20"
							/>
							<div className="relative z-10 flex h-full flex-col items-center justify-center gap-1 px-2 text-center">
								<LabelFacePreviewDisplay
									materialType={materialType}
									face={facePreview}
									dense={materialType === "single_end_care_label"}
								/>
							</div>
						</div>
						<p className="text-center text-[length:var(--text-mark)] text-brown">
							{mode === "fold" ? (
								<>
									展开 {itemDefaults.expandedWidthMm}×
									{itemDefaults.expandedHeightMm} mm · 折法{" "}
									{itemDefaults.foldMethod}（展开版位以工厂确认稿为准）
								</>
							) : (
								<>
									成品 {itemDefaults.finishedWidthMm}×
									{itemDefaults.finishedHeightMm} mm · 展开{" "}
									{extras.expandedSizeLabel}
								</>
							)}
						</p>
					</div>
				)}
			</div>

			<GuideLegend
				compact
				keys={mode === "fold" ? ["seam", "fold", "safeArea"] : ["seam", "stitch", "safeArea"]}
			/>

			<p className="text-[length:var(--text-mark)] text-brown">
				折线、安全区与实装定位仅作示意。进入画板后可在模板允许的区域内编辑稿件。
			</p>

			<div className="border border-line bg-paper">
				<SwatchPreview
					preview={preview}
					face={facePreview}
					kind={materialType}
					badge={badge}
					materialTextureUrl={materialTextureUrl}
					fixMethod={fixMethod}
					dimensionsMm={{
						widthMm: itemDefaults.finishedWidthMm,
						heightMm: itemDefaults.finishedHeightMm,
					}}
				/>
			</div>
		</div>
	);
}

function GarmentPreview({
	materialType,
	sewPlacement,
	labelW,
	labelH,
	preview,
}: {
	materialType: MaterialType;
	sewPlacement: string;
	labelW: number;
	labelH: number;
	preview: StylePreview;
}) {
	const isSide = sewPlacement.includes("侧缝");
	const isNeck = sewPlacement.includes("后领");

	return (
		<div className="mx-auto flex max-w-md flex-col items-center gap-2">
			<svg
				viewBox="0 0 200 220"
				className="h-56 w-full text-brown"
				aria-label="成衣实装定位示意"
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
				{isNeck && materialType !== "single_end_care_label" ? (
					<rect
						x={100 - labelW / 4}
						y={38}
						width={labelW / 2}
						height={labelH / 3}
						fill="var(--color-moss)"
						fillOpacity={0.35}
						stroke="var(--color-brick)"
					/>
				) : null}
				{isSide || materialType === "single_end_care_label" ? (
					<rect
						x={isSide ? 158 : 155}
						y={110}
						width={labelH / 3}
						height={labelW / 2}
						fill="var(--color-moss)"
						fillOpacity={0.35}
						stroke="var(--color-brick)"
					/>
				) : null}
			</svg>
			<p className="text-center text-[length:var(--text-meta)] text-brown">
				{preview.brandMark} · {sewPlacement}
			</p>
		</div>
	);
}