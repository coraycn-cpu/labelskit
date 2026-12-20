import type { MaterialType, StyleFacePreview } from "../../../shared/catalog";
import { presetIconIdForCareSymbol } from "../../../shared/care-symbol-glyphs";
import { PresetIconGlyph } from "../canvas/PresetIconGlyph";

function truncateForSchematic(text: string, max: number): string {
	const t = text.trim();
	if (t.length <= max) return t;
	return `${t.slice(0, Math.max(0, max - 1))}…`;
}

interface BlankLabelSchematicFaceProps {
	materialType: MaterialType;
	face: StyleFacePreview;
	/** 成品坐标系中的可印区（与示意图 SVG 同单位，已乘 scale） */
	x: number;
	y: number;
	w: number;
	h: number;
	markPx: number;
	metaPx: number;
}

/** 示意图标面：用 SVG 横排文字，避免 foreignObject 在窄标上竖排拆字。 */
export function BlankLabelSchematicFace({
	materialType,
	face,
	x,
	y,
	w,
	h,
	markPx,
	metaPx,
}: BlankLabelSchematicFaceProps) {
	const cx = x + w / 2;
	const lines: { text: string; size: number; fill: string }[] = [];

	if (materialType === "single_end_care_label") {
		if (face.composition) {
			lines.push({
				text: truncateForSchematic(face.composition, 32),
				size: metaPx,
				fill: "var(--color-ink)",
			});
		}
		for (const line of (face.careTextZh ?? "")
			.split("\n")
			.map((s) => s.trim())
			.filter(Boolean)
			.slice(0, 2)) {
			lines.push({
				text: truncateForSchematic(line, 26),
				size: metaPx,
				fill: "var(--color-brown)",
			});
		}
	} else if (materialType === "single_end_size_label") {
		lines.push({
			text: face.sizeLabel ?? face.logoText,
			size: markPx,
			fill: "var(--color-ink)",
		});
		if (face.subtitle) {
			lines.push({
				text: truncateForSchematic(face.subtitle, 18),
				size: metaPx,
				fill: "var(--color-brown)",
			});
		}
	} else {
		lines.push({
			text: truncateForSchematic(face.logoText, 24),
			size: markPx,
			fill: "var(--color-ink)",
		});
		if (face.subtitle) {
			lines.push({
				text: truncateForSchematic(face.subtitle, 18),
				size: metaPx,
				fill: "var(--color-brown)",
			});
		}
	}

	const symbols =
		materialType === "single_end_care_label" ? (face.careSymbols ?? []) : [];
	const iconSize = Math.min(12, markPx + 2, h * 0.14);
	const lineGap = metaPx * 1.3;
	const textBlockH = lines.length * lineGap;
	const iconsH = symbols.length > 0 ? iconSize + metaPx * 0.6 : 0;
	const totalH = textBlockH + iconsH;
	let textTop = y + Math.max(metaPx, (h - totalH) / 2 + metaPx * 0.85);

	const faceKind =
		materialType === "single_end_care_label"
			? "care"
			: materialType === "single_end_size_label"
				? "size"
				: "main";

	return (
		<g data-face-preview={faceKind}>
			{lines.map((line, i) => (
				<text
					key={`line-${i}`}
					x={cx}
					y={textTop + i * lineGap}
					textAnchor="middle"
					fontSize={line.size}
					fill={line.fill}
					fontFamily="var(--font-display), ui-sans-serif, system-ui, sans-serif"
					letterSpacing="0.04em"
				>
					{line.text}
				</text>
			))}
			{symbols.length > 0 ? (
				<foreignObject
					x={x + 2}
					y={textTop + textBlockH}
					width={Math.max(0, w - 4)}
					height={iconsH}
				>
					<div
						style={{
							display: "flex",
							width: `${Math.max(0, w - 4)}px`,
							height: `${iconsH}px`,
							alignItems: "center",
							justifyContent: "center",
							gap: "2px",
							flexWrap: "wrap",
							overflow: "hidden",
						}}
					>
						{symbols.map((id) => {
							const presetId = presetIconIdForCareSymbol(id);
							return presetId ? (
								<span
									key={id}
									style={{
										display: "inline-flex",
										width: iconSize,
										height: iconSize,
										flexShrink: 0,
									}}
								>
									<PresetIconGlyph
										presetIconId={presetId}
										className="h-full w-full"
									/>
								</span>
							) : null;
						})}
					</div>
				</foreignObject>
			) : null}
		</g>
	);
}