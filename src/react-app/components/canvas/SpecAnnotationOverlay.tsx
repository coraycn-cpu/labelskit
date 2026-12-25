/**
 * 规格线稿标注：Fold Back / Size Pip / Seam Allowance / 车缝位只读示意。
 * 不做 CAD 拖点。
 */

import { withParamDefaults } from "../../../shared/item-params";
import type { DesignItemParams } from "../../../shared/design";
import { CANVAS_PX_PER_MM } from "../../../shared/canvas-ui";
import { GUIDE_COLORS } from "../../../shared/guide-legend";
import {
	computeFoldGuideGeometryMm,
	computeSewGuideGeometryMm,
	resolveFixMethodForItem,
	resolveFoldMethodForItem,
} from "../../../shared/sew-guide-geometry";

interface SpecAnnotationOverlayProps {
	params: DesignItemParams;
	visible: boolean;
	/** 成品宽×高红色标注在标外（规格线稿模式） */
	showExternalDimensions?: boolean;
}

const SPEC_RED = GUIDE_COLORS.seam.dim;
const FOLD_AMBER = GUIDE_COLORS.fold.stroke;
const PIP_SLATE = GUIDE_COLORS.pip.stroke;
const GUIDE_GREY = GUIDE_COLORS.safeArea.stroke;

/**
 * 规格线稿红色尺寸字：不用 var(--font-body)（DM Sans 未加载 100/200，会回落到 400 显粗）。
 * Inter / Noto Sans SC 100 + SVG 描边细字，避免小字号 CJK 填色抗锯齿显得发粗。
 */
export const SPEC_DIM_FONT_STACK =
	'"Inter", "Helvetica Neue", "Noto Sans SC", system-ui, sans-serif';
export const SPEC_DIM_FONT_WEIGHT = 100;
/** 填色字形在小字号易被栅格化加粗；描边宽度与字号联动保持线稿感 */
export const SPEC_DIM_STROKE_WIDTH = 0.38;
const SPEC_DIM_LABEL_FONT_SIZE = 6.5;

function SpecDimText({
	x,
	y,
	textAnchor,
	fontSize,
	color = SPEC_RED,
	children,
}: {
	x: number;
	y: number;
	textAnchor: "start" | "middle" | "end";
	fontSize: number;
	color?: string;
	children: string;
}) {
	return (
		<text
			x={x}
			y={y}
			textAnchor={textAnchor}
			fill="none"
			stroke={color}
			strokeWidth={SPEC_DIM_STROKE_WIDTH * (fontSize / SPEC_DIM_LABEL_FONT_SIZE)}
			strokeLinejoin="round"
			strokeLinecap="round"
			fontFamily={SPEC_DIM_FONT_STACK}
			fontWeight={SPEC_DIM_FONT_WEIGHT}
			fontSize={fontSize}
			style={{
				fontFamily: SPEC_DIM_FONT_STACK,
				fontWeight: SPEC_DIM_FONT_WEIGHT,
				fontSize,
				fontSynthesis: "none",
				fontVariationSettings: '"wght" 100',
			}}
			data-spec-dim-label
		>
			{children}
		</text>
	);
}

function mm(n: number): number {
	return n * CANVAS_PX_PER_MM;
}

function dimArrowH(
	y: number,
	x1: number,
	x2: number,
	label: string,
	key: string,
	color: string = SPEC_RED,
) {
	const mid = (x1 + x2) / 2;
	return (
		<g key={key} stroke={color} fill={color} strokeWidth={0.75}>
			<line x1={x1} y1={y} x2={x2} y2={y} />
			<polygon points={`${x1},${y} ${x1 + 4},${y - 2.5} ${x1 + 4},${y + 2.5}`} />
			<polygon points={`${x2},${y} ${x2 - 4},${y - 2.5} ${x2 - 4},${y + 2.5}`} />
			<SpecDimText
				x={mid}
				y={y - 4}
				textAnchor="middle"
				fontSize={SPEC_DIM_LABEL_FONT_SIZE}
				color={color}
			>
				{label}
			</SpecDimText>
		</g>
	);
}

function dimArrowV(
	x: number,
	y1: number,
	y2: number,
	label: string,
	key: string,
	labelSide: "left" | "right" = "right",
	color: string = SPEC_RED,
) {
	const mid = (y1 + y2) / 2;
	return (
		<g key={key} stroke={color} fill={color} strokeWidth={0.75}>
			<line x1={x} y1={y1} x2={x} y2={y2} />
			<polygon points={`${x},${y1} ${x - 2.5},${y1 + 4} ${x + 2.5},${y1 + 4}`} />
			<polygon points={`${x},${y2} ${x - 2.5},${y2 - 4} ${x + 2.5},${y2 - 4}`} />
			<SpecDimText
				x={labelSide === "left" ? x - 5 : x + 5}
				y={mid + 3}
				textAnchor={labelSide === "left" ? "end" : "start"}
				fontSize={SPEC_DIM_LABEL_FONT_SIZE}
				color={color}
			>
				{label}
			</SpecDimText>
		</g>
	);
}

export function SpecAnnotationOverlay({
	params,
	visible,
	showExternalDimensions = false,
}: SpecAnnotationOverlayProps) {
	if (!visible) return null;
	const p = withParamDefaults(params);
	const w = p.finishedWidthMm;
	const h = p.finishedHeightMm;
	const foldBack = p.foldBackMm ?? 0;
	const sizePip = p.sizePipMm ?? 0;
	const seam = p.seamAllowanceMm ?? 0;
	const fixMethod = resolveFixMethodForItem(
		p.materialType,
		p.wovenTaxonomy?.fixMethod,
	);
	const foldMethod = resolveFoldMethodForItem(
		p.materialType,
		p.wovenTaxonomy?.wovenFoldMethod,
		p.foldMethod,
	);
	const sewGeom = computeSewGuideGeometryMm({
		widthMm: w,
		heightMm: h,
		fixMethod,
		foldBackMm: foldBack,
		seamAllowanceMm: seam,
		sewGuideOffsetMm: p.sewGuideOffsetMm,
	});
	const foldGeom = computeFoldGuideGeometryMm({
		widthMm: w,
		heightMm: h,
		foldMethod,
		fixMethod,
		foldBackMm: foldBack,
	});
	const isSize = p.materialType === "single_end_size_label";
	const pxW = mm(w);
	const pxH = mm(h);

	const seamLabel = seam > 0 ? `缝份 ${seam}mm` : "";
	const pipLabel = sizePip > 0 ? `可见高 ${sizePip}mm` : "";
	const sewCaption = p.sewPlacement ? `车缝：${p.sewPlacement}` : "";
	const foldCaption = foldGeom.label;
	const hasBottomCaption = Boolean(sewCaption || foldCaption);

	/** 尺寸/折位/可见高标注仅一条路径：标外箭头 + SpecDimText；关「尺寸」时全部隐藏，保留标内引导线。 */
	const showDimLabels = showExternalDimensions;

	const extPad = showDimLabels ? 36 : 0;
	const hasTopSeam =
		showDimLabels &&
		seam > 0 &&
		(sewGeom.edge === "left" ||
			sewGeom.edge === "right" ||
			sewGeom.edge === "both_ends" ||
			sewGeom.edge === "four");
	const foldArrowTopY = hasTopSeam && w < 22 ? -24 : -12;
	const showPip = isSize && sizePip > 0 && sizePip < h;
	const pipX =
		seam > 0 && sewGeom.edge === "top"
			? Math.abs(mm(sizePip) / 2 - mm(sewGeom.effectiveSeamDepthMm) / 2) >= 14
				? pxW + 22
				: pxW + 52
			: pxW + 12;

	return (
		<svg
			className="pointer-events-none absolute z-10 overflow-visible"
			// 父容器带 1px border 且为 border-box，偏移 -1px 让 (0,0)..(pxW,pxH) 与标签外框严丝合缝
			style={{ left: -extPad - 1, top: -extPad - 1 }}
			width={pxW + extPad * 2}
			height={pxH + extPad * 2}
			aria-hidden
		>
			<g transform={`translate(${extPad}, ${extPad})`}>
				<rect
					x={0.5}
					y={0.5}
					width={pxW - 1}
					height={pxH - 1}
					fill="none"
					stroke={GUIDE_GREY}
					strokeWidth={0.75}
				/>

				{showDimLabels
					? dimArrowH(
							pxH + 14,
							2,
							pxW - 2,
							`成品宽 ${w}mm`,
							"dim-w",
						)
					: null}
				{showDimLabels
					? dimArrowV(
							-12,
							2,
							pxH - 2,
							`成品高 ${h}mm`,
							"dim-h",
							"left",
						)
					: null}

				{showDimLabels && seam > 0 && sewGeom.edge === "top"
					? dimArrowV(
							pxW + 10,
							0,
							mm(sewGeom.effectiveSeamDepthMm),
							seamLabel,
							"dim-sa",
						)
					: null}
				{showDimLabels && seam > 0 && sewGeom.edge === "bottom"
					? dimArrowV(
							pxW + 10,
							pxH - mm(sewGeom.effectiveSeamDepthMm),
							pxH,
							seamLabel,
							"dim-sa",
						)
					: null}
				{showDimLabels &&
				seam > 0 &&
				(sewGeom.edge === "left" ||
					sewGeom.edge === "both_ends" ||
					sewGeom.edge === "four")
					? dimArrowH(
							-12,
							0,
							mm(sewGeom.effectiveSeamDepthMm),
							seamLabel,
							"dim-sa",
						)
					: null}
				{showDimLabels && seam > 0 && sewGeom.edge === "right"
					? dimArrowH(
							-12,
							pxW - mm(sewGeom.effectiveSeamDepthMm),
							pxW,
							seamLabel,
							"dim-sa",
						)
					: null}

				{showDimLabels && foldGeom.endFoldBackMm > 0
					? sewGeom.edge === "right"
						? dimArrowH(
								foldArrowTopY,
								0,
								mm(foldGeom.endFoldBackMm),
								foldGeom.label,
								"dim-fold",
								FOLD_AMBER,
							)
						: dimArrowH(
								foldArrowTopY,
								mm(w - foldGeom.endFoldBackMm),
								pxW,
								foldGeom.label,
								"dim-fold",
								FOLD_AMBER,
							)
					: null}

				{showDimLabels && showPip
					? dimArrowV(
							pipX,
							0,
							mm(sizePip),
							pipLabel,
							"dim-pip",
							"right",
							PIP_SLATE,
						)
					: null}

				{showPip ? (
					<line
						data-spec-pip-line
						x1={2}
						y1={mm(sizePip)}
						x2={pxW - 2}
						y2={mm(sizePip)}
						stroke={PIP_SLATE}
						strokeWidth={0.85}
						strokeDasharray={GUIDE_COLORS.pip.dasharray}
					/>
				) : null}

				{sewGeom.seamZones.map((zone) => (
					<rect
						key={`spec-seam-zone-${zone.side}`}
						data-spec-seam-zone={zone.side}
						x={mm(zone.x)}
						y={mm(zone.y)}
						width={mm(zone.width)}
						height={mm(zone.height)}
						fill={GUIDE_COLORS.seam.fill}
					/>
				))}
				{sewGeom.seamBoundaryLines.map((line) => (
					<line
						key={`spec-seam-line-${line.side}`}
						data-spec-seam-line={line.side}
						x1={mm(line.x1)}
						y1={mm(line.y1)}
						x2={mm(line.x2)}
						y2={mm(line.y2)}
						stroke={GUIDE_COLORS.seam.stroke}
						strokeWidth={0.85}
						strokeDasharray={GUIDE_COLORS.seam.dasharray}
					/>
				))}
				{foldGeom.lines.map((line, idx) => (
					<line
						key={`spec-fold-${line.kind}-${idx}`}
						data-spec-fold-line={line.kind}
						x1={mm(line.x1)}
						y1={mm(line.y1)}
						x2={mm(line.x2)}
						y2={mm(line.y2)}
						stroke={FOLD_AMBER}
						strokeWidth={line.kind === "fold_edge" ? 1.6 : 1.05}
						strokeDasharray={
							line.kind === "fold_edge"
								? GUIDE_COLORS.fold.dasharray
								: GUIDE_COLORS.fold.creaseDasharray
						}
					/>
				))}

				{hasBottomCaption ? (
					<text
						data-spec-bottom-caption
						x={pxW / 2}
						y={pxH + (showDimLabels ? 28 : 18)}
						textAnchor="middle"
						fill="#6b7280"
						style={{ fontSize: 8 }}
					>
						{sewCaption ? <tspan>{sewCaption}</tspan> : null}
						{sewCaption && foldCaption ? <tspan>{" · "}</tspan> : null}
						{foldCaption ? <tspan fill={FOLD_AMBER}>{foldCaption}</tspan> : null}
					</text>
				) : null}

			</g>
		</svg>
	);
}