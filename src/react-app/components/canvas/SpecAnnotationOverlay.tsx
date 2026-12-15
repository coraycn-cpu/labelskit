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
}

function mm(n: number): number {
	return n * CANVAS_PX_PER_MM;
}

export function SpecAnnotationOverlay({
	params,
	visible,
}: SpecAnnotationOverlayProps) {
	if (!visible) return null;
	const p = withParamDefaults(params);
	const w = p.finishedWidthMm;
	const h = p.finishedHeightMm;
	const foldBack = p.foldBackMm ?? 0;
	const sizePip = p.sizePipMm ?? 0;
	const seam = p.seamAllowanceMm ?? 0;
	const isDoubleEnd = p.materialType === "double_end_main_label";
	const isSize = p.materialType === "single_end_size_label";

	const captions: {
		key: string;
		text: string;
		x: number;
		y: number;
		anchor: "start" | "middle" | "end";
	}[] = [];
	if (foldBack > 0 && isDoubleEnd) {
		const narrow = w < foldBack * 2 + 10;
		captions.push(
			{
				key: "fb-l",
				text: `Fold Back ${foldBack}mm`,
				x: narrow ? 3 : mm(foldBack / 2),
				y: mm(h) + 12,
				anchor: narrow ? "start" : "middle",
			},
			{
				key: "fb-r",
				text: `Fold Back ${foldBack}mm`,
				x: narrow ? mm(w) - 3 : mm(w - foldBack / 2),
				y: mm(h) + 12,
				anchor: narrow ? "end" : "middle",
			},
		);
	} else if (foldBack > 0) {
		captions.push({
			key: "fb-t",
			text: `折回 ${foldBack}mm`,
			x: mm(w / 2),
			y: -8,
			anchor: "middle",
		});
	}
	if (sizePip > 0 && isSize) {
		captions.push({
			key: "pip",
			text: `Size Pip ${sizePip}mm`,
			x: mm(w / 2),
			y: mm(Math.min(sizePip, h)) + 12,
			anchor: "middle",
		});
	}
	if (seam > 0) {
		captions.push({
			key: "sa",
			text: `Seam ${seam}mm`,
			x: mm(w) + 4,
			y: mm(Math.min(seam, h * 0.4)) + 3,
			anchor: "start",
		});
	}

	return (
		<svg
			className="pointer-events-none absolute inset-0 z-10 overflow-visible"
			width={mm(w)}
			height={mm(h)}
			aria-hidden
		>
			<rect
				x={0.5}
				y={0.5}
				width={mm(w) - 1}
				height={mm(h) - 1}
				fill="none"
				stroke="#b54a3a"
				strokeWidth={1}
				strokeDasharray="4 3"
				opacity={0.85}
			/>

			{foldBack > 0 && isDoubleEnd ? (
				<>
					<rect
						x={0}
						y={0}
						width={mm(foldBack)}
						height={mm(h)}
						fill="color-mix(in srgb, #b54a3a 18%, transparent)"
						stroke="#b54a3a"
						strokeWidth={1}
						strokeDasharray="3 2"
					/>
					<rect
						x={mm(w - foldBack)}
						y={0}
						width={mm(foldBack)}
						height={mm(h)}
						fill="color-mix(in srgb, #b54a3a 18%, transparent)"
						stroke="#b54a3a"
						strokeWidth={1}
						strokeDasharray="3 2"
					/>
				</>
			) : null}

			{foldBack > 0 && !isDoubleEnd ? (
				<rect
					x={0}
					y={0}
					width={mm(w)}
					height={mm(Math.min(foldBack, h * 0.35))}
					fill="color-mix(in srgb, #b54a3a 16%, transparent)"
					stroke="#b54a3a"
					strokeWidth={1}
					strokeDasharray="3 2"
				/>
			) : null}

			{sizePip > 0 && isSize ? (
				<line
					x1={2}
					y1={mm(Math.min(sizePip, h))}
					x2={mm(w) - 2}
					y2={mm(Math.min(sizePip, h))}
					stroke="#2f5d50"
					strokeWidth={1.5}
					strokeDasharray="5 3"
				/>
			) : null}

			{seam > 0 ? (
				<line
					x1={0}
					y1={mm(Math.min(seam, h * 0.4))}
					x2={mm(w)}
					y2={mm(Math.min(seam, h * 0.4))}
					stroke="#c47b2c"
					strokeWidth={1.25}
				/>
			) : null}

			{p.sewPlacement ? (
				<text
					x={mm(w / 2)}
					y={mm(h) + 26}
					textAnchor="middle"
					fill="#5c4a3a"
					style={{ fontSize: 9 }}
				>
					车缝：{p.sewPlacement}
				</text>
			) : null}

			{captions.map((l) => (
				<text
					key={l.key}
					x={l.x}
					y={l.y}
					textAnchor={l.anchor}
					fill="#b54a3a"
					style={{ fontSize: 8 }}
				>
					{l.text}
				</text>
			))}
		</svg>
	);
}
