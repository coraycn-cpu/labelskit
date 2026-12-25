/**
 * 规格线稿标注：Fold Back / Size Pip / Seam Allowance / 车缝位只读示意。
 * 不做 CAD 拖点。
 */

import { withParamDefaults } from "../../../shared/item-params";
import type { DesignItemParams } from "../../../shared/design";
import { CANVAS_PX_PER_MM } from "../../../shared/canvas-ui";
import {
	computeSewGuideGeometryMm,
	resolveFixMethodForItem,
} from "../../../shared/sew-guide-geometry";

interface SpecAnnotationOverlayProps {
	params: DesignItemParams;
	visible: boolean;
	/** 成品宽×高红色标注在标外（规格线稿模式） */
	showExternalDimensions?: boolean;
}

const SPEC_RED = "#b91c1c";
const GUIDE_GREY = "#9ca3af";
const GUIDE_FILL = "color-mix(in srgb, #9ca3af 12%, transparent)";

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
	children,
}: {
	x: number;
	y: number;
	textAnchor: "start" | "middle" | "end";
	fontSize: number;
	children: string;
}) {
	return (
		<text
			x={x}
			y={y}
			textAnchor={textAnchor}
			fill="none"
			stroke={SPEC_RED}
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
) {
	const mid = (x1 + x2) / 2;
	return (
		<g key={key} stroke={SPEC_RED} fill={SPEC_RED} strokeWidth={0.75}>
			<line x1={x1} y1={y} x2={x2} y2={y} />
			<polygon points={`${x1},${y} ${x1 + 4},${y - 2.5} ${x1 + 4},${y + 2.5}`} />
			<polygon points={`${x2},${y} ${x2 - 4},${y - 2.5} ${x2 - 4},${y + 2.5}`} />
			<SpecDimText
				x={mid}
				y={y - 4}
				textAnchor="middle"
				fontSize={SPEC_DIM_LABEL_FONT_SIZE}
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
) {
	const mid = (y1 + y2) / 2;
	return (
		<g key={key} stroke={SPEC_RED} fill={SPEC_RED} strokeWidth={0.75}>
			<line x1={x} y1={y1} x2={x} y2={y2} />
			<polygon points={`${x},${y1} ${x - 2.5},${y1 + 4} ${x + 2.5},${y1 + 4}`} />
			<polygon points={`${x},${y2} ${x - 2.5},${y2 - 4} ${x + 2.5},${y2 - 4}`} />
			<SpecDimText
				x={labelSide === "left" ? x - 5 : x + 5}
				y={mid + 3}
				textAnchor={labelSide === "left" ? "end" : "start"}
				fontSize={SPEC_DIM_LABEL_FONT_SIZE}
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
	const sewGeom = computeSewGuideGeometryMm({
		widthMm: w,
		heightMm: h,
		fixMethod,
		foldBackMm: foldBack,
		seamAllowanceMm: seam,
		sewGuideOffsetMm: p.sewGuideOffsetMm,
	});
	const isDoubleEnd = p.materialType === "double_end_main_label";
	const isSize = p.materialType === "single_end_size_label";
	const pxW = mm(w);
	const pxH = mm(h);

	const foldLabel =
		foldBack > 0 ? `折回 ${foldBack}mm` : "";
	const seamLabel = seam > 0 ? `缝份 ${seam}mm` : "";
	const pipLabel = sizePip > 0 ? `可见高 ${sizePip}mm` : "";

	/** 红色 mm 标注仅一条路径：标外箭头 + SpecDimText；关「尺寸」时全部隐藏，保留灰色引导线。 */
	const showDimLabels = showExternalDimensions;

	const extPad = showDimLabels ? 36 : 0;
	const foldArrowY = pxH + 26;
	const hasTopSeamArrow =
		showDimLabels && seam > 0 && sewGeom.edge === "top";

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

				{showDimLabels && foldBack > 0 && isDoubleEnd
					? dimArrowH(foldArrowY, 0, mm(foldBack), foldLabel, "dim-fb-l")
					: null}
				{showDimLabels && foldBack > 0 && isDoubleEnd
					? dimArrowH(
							sewGeom.edge === "right" ? foldArrowY : -12,
							mm(w - foldBack),
							pxW,
							foldLabel,
							"dim-fb-r",
						)
					: null}

				{showDimLabels && foldBack > 0 && !isDoubleEnd
					? dimArrowV(
							hasTopSeamArrow ? pxW + 46 : pxW + 14,
							0,
							mm(Math.min(foldBack, h * 0.35)),
							foldLabel,
							"dim-fb-t",
						)
					: null}

				{showDimLabels && seam > 0 && sewGeom.edge === "top"
					? dimArrowV(
							pxW + 14,
							0,
							mm(sewGeom.effectiveSeamDepthMm),
							seamLabel,
							"dim-sa",
						)
					: null}
				{showDimLabels && seam > 0 && sewGeom.edge === "bottom"
					? dimArrowV(
							pxW + 14,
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

				{showDimLabels && sizePip > 0 && isSize
					? dimArrowV(
							-12,
							0,
							mm(Math.min(sizePip, h)),
							pipLabel,
							"dim-pip",
							"left",
						)
					: null}

				{foldBack > 0 && isDoubleEnd ? (
					<>
						<rect
							x={0}
							y={0}
							width={mm(foldBack)}
							height={pxH}
							fill={GUIDE_FILL}
							stroke={GUIDE_GREY}
							strokeWidth={0.75}
							strokeDasharray="3 2"
						/>
						<rect
							x={mm(w - foldBack)}
							y={0}
							width={mm(foldBack)}
							height={pxH}
							fill={GUIDE_FILL}
							stroke={GUIDE_GREY}
							strokeWidth={0.75}
							strokeDasharray="3 2"
						/>
					</>
				) : null}

				{foldBack > 0 && !isDoubleEnd ? (
					<rect
						x={0}
						y={0}
						width={pxW}
						height={mm(Math.min(foldBack, h * 0.35))}
						fill={GUIDE_FILL}
						stroke={GUIDE_GREY}
						strokeWidth={0.75}
						strokeDasharray="3 2"
					/>
				) : null}

				{sizePip > 0 && isSize ? (
					<line
						x1={2}
						y1={mm(Math.min(sizePip, h))}
						x2={pxW - 2}
						y2={mm(Math.min(sizePip, h))}
						stroke={GUIDE_GREY}
						strokeWidth={0.75}
						strokeDasharray="4 3"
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
						fill="rgba(162, 79, 63, 0.11)"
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
						stroke="#a24f3f"
						strokeWidth={0.8}
						strokeDasharray="3 2"
					/>
				))}
				{sewGeom.stitchLines.map((line) => (
					<line
						key={`spec-stitch-${line.side}`}
						data-sew-stitch={line.side}
						x1={mm(line.x1)}
						y1={mm(line.y1)}
						x2={mm(line.x2)}
						y2={mm(line.y2)}
						stroke="#5a534a"
						strokeWidth={0.7}
						strokeDasharray="2.5 2"
						opacity={0.7}
					/>
				))}

				{p.sewPlacement ? (
					<text
						x={pxW / 2}
						y={pxH + (showDimLabels ? 40 : 22)}
						textAnchor="middle"
						fill="#6b7280"
						style={{ fontSize: 8 }}
					>
						车缝：{p.sewPlacement}
					</text>
				) : null}

			</g>
		</svg>
	);
}