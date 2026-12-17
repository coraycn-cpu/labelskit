/**
 * 规格线稿标注：Fold Back / Size Pip / Seam Allowance / 车缝位只读示意。
 * 不做 CAD 拖点。
 */

import { withParamDefaults } from "../../../shared/item-params";
import type { DesignItemParams } from "../../../shared/design";
import { CANVAS_PX_PER_MM } from "../../../shared/canvas-ui";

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
 * Inter 200 + Noto Sans SC 200 单独拉字重，仅用于本 overlay。
 */
export const SPEC_DIM_FONT_STACK =
	'"Inter", "Helvetica Neue", "Noto Sans SC", system-ui, sans-serif';
export const SPEC_DIM_FONT_WEIGHT = 200;
const SPEC_DIM_ARROW_FONT_SIZE = 7;
const SPEC_DIM_CAPTION_FONT_SIZE = 6.5;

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
			fill={SPEC_RED}
			fontFamily={SPEC_DIM_FONT_STACK}
			fontWeight={SPEC_DIM_FONT_WEIGHT}
			fontSize={fontSize}
			style={{
				fontFamily: SPEC_DIM_FONT_STACK,
				fontWeight: SPEC_DIM_FONT_WEIGHT,
				fontSize,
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
				fontSize={SPEC_DIM_ARROW_FONT_SIZE}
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
) {
	const mid = (y1 + y2) / 2;
	return (
		<g key={key} stroke={SPEC_RED} fill={SPEC_RED} strokeWidth={0.75}>
			<line x1={x} y1={y1} x2={x} y2={y2} />
			<polygon points={`${x},${y1} ${x - 2.5},${y1 + 4} ${x + 2.5},${y1 + 4}`} />
			<polygon points={`${x},${y2} ${x - 2.5},${y2 - 4} ${x + 2.5},${y2 - 4}`} />
			<SpecDimText
				x={x + 5}
				y={mid + 3}
				textAnchor="start"
				fontSize={SPEC_DIM_ARROW_FONT_SIZE}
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
	const seamDrawMm = seam > 0 ? Math.min(seam, h * 0.4) : 0;
	const isDoubleEnd = p.materialType === "double_end_main_label";
	const isSize = p.materialType === "single_end_size_label";
	const pxW = mm(w);
	const pxH = mm(h);

	const foldLabel =
		foldBack > 0 ? `折回 ${foldBack}mm` : "";
	const seamLabel = seam > 0 ? `缝份 ${seam}mm` : "";
	const pipLabel = sizePip > 0 ? `可见高 ${sizePip}mm` : "";

	/** 无标外箭头时，用短文标注在引导线旁 */
	const captions: {
		key: string;
		text: string;
		x: number;
		y: number;
		anchor: "start" | "middle" | "end";
	}[] = [];

	const useDimArrows = showExternalDimensions;

	if (foldBack > 0 && isDoubleEnd && !useDimArrows) {
		const narrow = w < foldBack * 2 + 10;
		captions.push(
			{
				key: "fb-l",
				text: foldLabel,
				x: narrow ? 3 : mm(foldBack / 2),
				y: pxH + 18,
				anchor: narrow ? "start" : "middle",
			},
			{
				key: "fb-r",
				text: foldLabel,
				x: narrow ? pxW - 3 : mm(w - foldBack / 2),
				y: pxH + 18,
				anchor: narrow ? "end" : "middle",
			},
		);
	} else if (foldBack > 0 && !isDoubleEnd && !useDimArrows) {
		captions.push({
			key: "fb-t",
			text: foldLabel,
			x: mm(w / 2),
			y: -6,
			anchor: "middle",
		});
	}
	if (sizePip > 0 && isSize && !useDimArrows) {
		captions.push({
			key: "pip",
			text: pipLabel,
			x: mm(w / 2),
			y: mm(Math.min(sizePip, h)) + 14,
			anchor: "middle",
		});
	}
	if (seam > 0 && !useDimArrows) {
		captions.push({
			key: "sa",
			text: seamLabel,
			x: pxW + 8,
			y: mm(seamDrawMm) + 3,
			anchor: "start",
		});
	}

	const extPad = showExternalDimensions ? 36 : 0;
	const foldArrowY = pxH + 26;

	return (
		<svg
			className="pointer-events-none absolute z-10 overflow-visible"
			style={{ left: -extPad, top: -extPad }}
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

				{showExternalDimensions
					? dimArrowH(
							pxH + 14,
							2,
							pxW - 2,
							`成品宽 ${w}mm`,
							"dim-w",
						)
					: null}
				{showExternalDimensions
					? dimArrowV(
							-12,
							2,
							pxH - 2,
							`成品高 ${h}mm`,
							"dim-h",
						)
					: null}

				{useDimArrows && foldBack > 0 && isDoubleEnd
					? dimArrowH(foldArrowY, 0, mm(foldBack), foldLabel, "dim-fb-l")
					: null}
				{useDimArrows && foldBack > 0 && isDoubleEnd
					? dimArrowH(
							foldArrowY,
							mm(w - foldBack),
							pxW,
							foldLabel,
							"dim-fb-r",
						)
					: null}

				{useDimArrows && foldBack > 0 && !isDoubleEnd
					? dimArrowV(
							pxW + 14,
							0,
							mm(Math.min(foldBack, h * 0.35)),
							foldLabel,
							"dim-fb-t",
						)
					: null}

				{useDimArrows && seam > 0
					? dimArrowV(pxW + 14, 0, mm(seamDrawMm), seamLabel, "dim-sa")
					: null}

				{useDimArrows && sizePip > 0 && isSize
					? dimArrowV(
							-12,
							0,
							mm(Math.min(sizePip, h)),
							pipLabel,
							"dim-pip",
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

				{seam > 0 ? (
					<line
						x1={0}
						y1={mm(seamDrawMm)}
						x2={pxW}
						y2={mm(seamDrawMm)}
						stroke={GUIDE_GREY}
						strokeWidth={0.75}
						strokeDasharray="3 2"
					/>
				) : null}

				{p.sewPlacement ? (
					<text
						x={pxW / 2}
						y={pxH + (showExternalDimensions ? 40 : 22)}
						textAnchor="middle"
						fill="#6b7280"
						style={{ fontSize: 8 }}
					>
						车缝：{p.sewPlacement}
					</text>
				) : null}

				{captions.map((l) => (
					<SpecDimText
						key={l.key}
						x={l.x}
						y={l.y}
						textAnchor={l.anchor}
						fontSize={SPEC_DIM_CAPTION_FONT_SIZE}
					>
						{l.text}
					</SpecDimText>
				))}
			</g>
		</svg>
	);
}