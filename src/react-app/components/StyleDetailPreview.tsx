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

const tabs: { id: DetailPreviewMode; label: string }[] = [
	{ id: "flat", label: "实缝效果" },
	{ id: "fold", label: "规格线稿" },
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

	const hasHorizontalCenterCrease =
		mode === "fold" &&
		foldGeom.lines.some(
			(line) => line.kind === "center_crease" && Math.abs(line.y1 - line.y2) < 1e-6,
		);
	const basePad = Math.max(4, Math.min(8, Math.min(w, h) * 0.05));
	let safeLeft = basePad;
	let safeTop = basePad;
	let safeRight = w - basePad;
	let safeBottom = h - basePad;
	for (const zone of sewGeom.seamZones) {
		if (zone.side === "top") safeTop = Math.max(safeTop, zone.height * scale + 3);
		else if (zone.side === "bottom") safeBottom = Math.min(safeBottom, h - zone.height * scale - 3);
		else if (zone.side === "left") safeLeft = Math.max(safeLeft, zone.width * scale + 3);
		else if (zone.side === "right") safeRight = Math.min(safeRight, w - zone.width * scale - 3);
	}
	for (const line of foldGeom.lines) {
		if (line.kind === "end_left") safeLeft = Math.max(safeLeft, line.x1 * scale + 3);
		else if (line.kind === "end_right") safeRight = Math.min(safeRight, line.x1 * scale - 3);
	}
	if (hasHorizontalCenterCrease) {
		safeBottom = Math.min(safeBottom, h / 2 - 4);
	}
	const safeW = Math.max(12, safeRight - safeLeft);
	const safeH = Math.max(12, safeBottom - safeTop);

	const stitchInsetPx = Math.ceil(sewGeom.stitchInsetMm * scale) + 4;
	const flatPadTop = sewGeom.stitchLines.some((l) => l.side === "top") ? Math.max(8, stitchInsetPx) : 8;
	const flatPadBottom = sewGeom.stitchLines.some((l) => l.side === "bottom") ? Math.max(8, stitchInsetPx) : 8;
	const flatPadLeft = sewGeom.stitchLines.some((l) => l.side === "left") ? Math.max(8, stitchInsetPx) : 8;
	const flatPadRight = sewGeom.stitchLines.some((l) => l.side === "right") ? Math.max(8, stitchInsetPx) : 8;

	return (
		<div className="space-y-3">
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
				{badge ? (
					<span className="absolute left-3 top-3 z-20 rounded-[var(--radius-sm)] border border-line bg-paper px-1.5 py-0.5 text-[length:var(--text-mark)] text-brown">
						{badge}
					</span>
				) : null}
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
									data-detail-safe-area=""
									className="pointer-events-none absolute z-10 border border-dashed"
									style={{
										left: safeLeft,
										top: safeTop,
										width: safeW,
										height: safeH,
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
								showStitchLines={mode !== "fold"}
								zIndexClass="z-20"
							/>
							{mode === "fold" ? (
								<>
									<div
										data-detail-face-content=""
										className="absolute z-10 flex flex-col items-center justify-center overflow-hidden px-1 text-center"
										style={{
											left: safeLeft,
											top: safeTop,
											width: safeW,
											height: safeH,
										}}
									>
										<LabelFacePreviewDisplay
											materialType={materialType}
											face={facePreview}
											dense={safeW < 115 || safeH < 130}
										/>
									</div>
									{hasHorizontalCenterCrease ? (
										<div
											data-detail-back-face=""
											className="pointer-events-none absolute z-10 flex items-center justify-center px-1 text-center"
											style={{
												left: basePad,
												top: h / 2 + 4,
												width: Math.max(12, w - basePad * 2),
												height: Math.max(12, h / 2 - basePad - 4),
											}}
										>
											<span className="text-[9px] text-current/45">
												背面（对折后朝内）
											</span>
										</div>
									) : null}
								</>
							) : (
								<div
									data-detail-face-content=""
									className="relative z-10 flex h-full w-full flex-col items-center justify-center gap-1 overflow-hidden text-center"
									style={{
										paddingTop: flatPadTop,
										paddingBottom: flatPadBottom,
										paddingLeft: flatPadLeft,
										paddingRight: flatPadRight,
									}}
								>
									<LabelFacePreviewDisplay
										materialType={materialType}
										face={facePreview}
										dense={w < 110 || h < 110}
									/>
								</div>
							)}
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
	const isSide =
		sewPlacement.includes("侧缝") || materialType === "single_end_care_label";
	const isHem = /下摆|衣摆|裾/.test(sewPlacement);
	const isSleeve = sewPlacement.includes("袖");
	const isWaist = /腰|裤/.test(sewPlacement);
	const isNeck =
		sewPlacement.includes("后领") || (!isSide && !isHem && !isSleeve && !isWaist);

	const rectW = Math.max(10, Math.min(26, labelW * 0.22));
	const rectH = Math.max(10, Math.min(34, labelH * 0.22));
	const neckW = Math.min(34, Math.max(16, labelW * 0.28));
	const neckH = Math.min(16, Math.max(8, labelH * 0.16));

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
						data-garment-marker="neck"
						x={100 - neckW / 2}
						y={40}
						width={neckW}
						height={neckH}
						fill="var(--color-moss)"
						fillOpacity={0.35}
						stroke="var(--color-brick)"
					/>
				) : null}
				{isSide ? (
					<rect
						data-garment-marker="side"
						x={157 - rectW}
						y={112}
						width={rectW}
						height={rectH}
						fill="var(--color-moss)"
						fillOpacity={0.35}
						stroke="var(--color-brick)"
					/>
				) : null}
				{isHem ? (
					<rect
						data-garment-marker="hem"
						x={132 - rectW / 2}
						y={196 - rectH}
						width={rectW}
						height={rectH}
						fill="var(--color-moss)"
						fillOpacity={0.35}
						stroke="var(--color-brick)"
					/>
				) : null}
				{isSleeve ? (
					<rect
						data-garment-marker="sleeve"
						x={34}
						y={74}
						width={Math.min(16, rectW)}
						height={Math.min(14, rectH)}
						fill="var(--color-moss)"
						fillOpacity={0.35}
						stroke="var(--color-brick)"
					/>
				) : null}
				{isWaist ? (
					<rect
						data-garment-marker="waist"
						x={100 - rectW / 2}
						y={152}
						width={rectW}
						height={Math.min(18, rectH)}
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