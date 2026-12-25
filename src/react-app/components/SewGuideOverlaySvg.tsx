import type { CSSProperties } from "react";
import { GUIDE_COLORS } from "../../shared/guide-legend";
import type { SewGuideGeometryMm } from "../../shared/sew-guide-geometry";

interface SewGuideOverlaySvgProps {
	geometry: SewGuideGeometryMm;
	widthMm: number;
	heightMm: number;
	pixelWidth: number;
	pixelHeight: number;
	darkSurface: boolean;
	/** 方案 A：实缝默认 false（仅针迹），开启后叠加缝份禁印区与「缝份」标注 */
	showSeamGuides: boolean;
	showStitchLines?: boolean;
	zIndexClass?: string;
}

/**
 * 统一的标内车缝针迹与车缝位辅助区叠层。
 * 使用像素空间 viewBox，避免 dasharray 与 strokeWidth 随毫米尺寸被过度放大或压扁。
 */
export function SewGuideOverlaySvg({
	geometry,
	widthMm,
	heightMm,
	pixelWidth,
	pixelHeight,
	darkSurface,
	showSeamGuides,
	showStitchLines = true,
	zIndexClass = "z-10",
}: SewGuideOverlaySvgProps) {
	if (
		geometry.edge === "none" ||
		widthMm <= 0 ||
		heightMm <= 0 ||
		pixelWidth <= 0 ||
		pixelHeight <= 0
	) {
		return null;
	}

	const svgW = Math.max(1, pixelWidth);
	const svgH = Math.max(1, pixelHeight);
	const sx = svgW / widthMm;
	const sy = svgH / heightMm;

	const zoneFill = darkSurface
		? GUIDE_COLORS.seam.fillDark
		: GUIDE_COLORS.seam.fill;
	const boundaryStroke = darkSurface
		? GUIDE_COLORS.seam.strokeDark
		: GUIDE_COLORS.seam.stroke;
	const stitchStroke = darkSurface
		? GUIDE_COLORS.stitch.strokeDark
		: GUIDE_COLORS.stitch.stroke;

	const primary = showSeamGuides ? geometry.seamZones[0] : undefined;
	const showBadge = Boolean(primary) && svgW >= 64 && svgH >= 44;
	const badgeText = primary
		? svgW < 92
			? "缝份"
			: primary.label
		: "";

	let badgeStyle: CSSProperties | undefined;
	if (primary && showBadge) {
		if (primary.side === "top") {
			const zonePx = primary.height * sy;
			const top = Math.max(
				2,
				Math.min(
					zonePx >= 18 ? Math.round((zonePx - 14) / 2) : Math.round(zonePx + 2),
					svgH - 18,
				),
			);
			badgeStyle = {
				left: "50%",
				transform: "translateX(-50%)",
				top,
			};
		} else if (primary.side === "bottom") {
			const zonePx = primary.height * sy;
			const bottom = Math.max(
				2,
				Math.min(
					zonePx >= 18 ? Math.round((zonePx - 14) / 2) : Math.round(zonePx + 2),
					svgH - 18,
				),
			);
			badgeStyle = {
				left: "50%",
				transform: "translateX(-50%)",
				bottom,
			};
		} else if (primary.side === "left") {
			const zonePx = primary.width * sx;
			badgeStyle = {
				left: Math.min(Math.round(zonePx + 3), Math.max(2, svgW - 64)),
				top: 3,
			};
		} else {
			const zonePx = primary.width * sx;
			badgeStyle = {
				right: Math.min(Math.round(zonePx + 3), Math.max(2, svgW - 64)),
				top: 3,
			};
		}
	}

	return (
		<div
			data-sew-overlay
			className={`pointer-events-none absolute inset-0 overflow-hidden ${zIndexClass}`}
			aria-hidden
		>
			<svg
				viewBox={`0 0 ${svgW} ${svgH}`}
				preserveAspectRatio="none"
				className="h-full w-full"
			>
				{showSeamGuides
					? geometry.seamZones.map((zone) => (
							<rect
								key={`zone-${zone.side}`}
								data-sew-guide-zone={zone.side}
								x={zone.x * sx}
								y={zone.y * sy}
								width={zone.width * sx}
								height={zone.height * sy}
								fill={zoneFill}
							/>
						))
					: null}
				{showSeamGuides
					? geometry.seamBoundaryLines.map((line) => (
							<line
								key={`bound-${line.side}`}
								data-sew-guide-line={line.side}
								x1={line.x1 * sx}
								y1={line.y1 * sy}
								x2={line.x2 * sx}
								y2={line.y2 * sy}
								stroke={boundaryStroke}
								strokeWidth={1}
								strokeDasharray={GUIDE_COLORS.seam.dasharray}
								strokeOpacity={0.9}
							/>
						))
					: null}
				{showStitchLines && !showSeamGuides
					? geometry.stitchLines.map((line) => (
							<line
								key={`stitch-${line.side}`}
								data-sew-stitch={line.side}
								x1={line.x1 * sx}
								y1={line.y1 * sy}
								x2={line.x2 * sx}
								y2={line.y2 * sy}
								stroke={stitchStroke}
								strokeWidth={1.25}
								strokeDasharray={GUIDE_COLORS.stitch.dasharray}
								strokeLinecap="round"
							/>
						))
					: null}
			</svg>
			{showBadge && badgeStyle ? (
				<span
					data-sew-guide-label
					style={{
						...badgeStyle,
						color: GUIDE_COLORS.seam.stroke,
						borderColor: "rgba(194, 65, 75, 0.45)",
					}}
					className="pointer-events-none absolute whitespace-nowrap rounded-xs border bg-paper/95 px-1 py-0 text-[9px] font-medium leading-[1.35]"
				>
					{badgeText}
				</span>
			) : null}
		</div>
	);
}
