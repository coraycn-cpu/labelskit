import type { MaterialType, StyleFacePreview } from "../../../shared/catalog";
import type { PreviewRect } from "../../../shared/blank-label-preview";
import { presetIconIdForCareSymbol } from "../../../shared/care-symbol-glyphs";
import { SCHEMATIC_FONT_MM } from "../../../shared/schematic-face-layout";
import { PresetIconGlyph } from "../canvas/PresetIconGlyph";

const SCHEMATIC_FONT =
	"system-ui, -apple-system, 'Segoe UI', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif";

function wrapTextLinesMm(
	text: string,
	widthMm: number,
	fontSizeMm: number,
	maxLines: number,
): string[] {
	const t = text.trim();
	if (!t) return [];
	const hasCjk = /[\u4e00-\u9fff\u3400-\u4dbf]/.test(t);
	const charW = fontSizeMm * (hasCjk ? 1.02 : 0.55);
	const maxChars = Math.max(2, Math.floor((widthMm * 0.86) / charW));
	const out: string[] = [];
	let line = "";
	for (const ch of t) {
		const next = line + ch;
		if (next.length > maxChars && line) {
			out.push(line);
			line = ch;
			if (out.length >= maxLines) break;
		} else {
			line = next;
		}
	}
	if (line && out.length < maxLines) out.push(line);
	if (out.length > maxLines) {
		const last = out[maxLines - 1]!;
		out[maxLines - 1] = last.length > 1 ? `${last.slice(0, -1)}…` : "…";
		out.length = maxLines;
	}
	return out;
}

interface BlankLabelSchematicFaceProps {
	materialType: MaterialType;
	face: StyleFacePreview;
	/** 可印区内侧（毫米） */
	innerMm: PreviewRect;
	scale: number;
	labelOriginPx: { x: number; y: number };
}

function mmToX(
	mm: number,
	scale: number,
	origin: { x: number; y: number },
): number {
	return origin.x + mm * scale;
}

function mmToY(
	mm: number,
	scale: number,
	origin: { x: number; y: number },
): number {
	return origin.y + mm * scale;
}

/** 标面按画布默认字号（mm）等比例放大，不横向压扁。 */
export function BlankLabelSchematicFace({
	materialType,
	face,
	innerMm,
	scale,
	labelOriginPx,
}: BlankLabelSchematicFaceProps) {
	const x = mmToX(innerMm.x, scale, labelOriginPx);
	const w = innerMm.w * scale;
	const cx = x + w / 2;
	const faceKind =
		materialType === "single_end_care_label"
			? "care"
			: materialType === "single_end_size_label"
				? "size"
				: "main";

	if (materialType === "single_end_care_label") {
		const symbols = face.careSymbols ?? [];
		const compMm = SCHEMATIC_FONT_MM.composition;
		const careMm = SCHEMATIC_FONT_MM.careTextZh;
		const iconMm = Math.min(
			SCHEMATIC_FONT_MM.careIcon,
			(innerMm.w - 0.8) / Math.max(symbols.length, 1),
		);
		const rows: { text: string; sizeMm: number; fill: string }[] = [];
		if (face.composition) {
			for (const line of wrapTextLinesMm(
				face.composition,
				innerMm.w,
				compMm,
				3,
			)) {
				rows.push({ text: line, sizeMm: compMm, fill: "var(--color-ink)" });
			}
		}
		for (const line of wrapTextLinesMm(
			(face.careTextZh ?? "").replace(/\n/g, " "),
			innerMm.w,
			careMm,
			2,
		)) {
			rows.push({ text: line, sizeMm: careMm, fill: "var(--color-brown)" });
		}
		const lineGapMm = careMm * 1.35;
		const iconsBlockMm = symbols.length > 0 ? iconMm + careMm * 0.35 : 0;
		const textBlockMm = rows.length * lineGapMm;
		const totalMm = textBlockMm + iconsBlockMm;
		const startMm =
			innerMm.y + Math.max(careMm, (innerMm.h - totalMm) / 2 + careMm * 0.75);

		return (
			<g data-face-preview={faceKind}>
				{rows.map((row, i) => {
					const py = mmToY(startMm + i * lineGapMm, scale, labelOriginPx);
					return (
						<text
							key={`care-${i}`}
							x={cx}
							y={py}
							textAnchor="middle"
							fontSize={row.sizeMm * scale}
							fill={row.fill}
							fontFamily={SCHEMATIC_FONT}
						>
							{row.text}
						</text>
					);
				})}
				{symbols.length > 0 ? (
					<foreignObject
						x={mmToX(innerMm.x, scale, labelOriginPx)}
						y={mmToY(startMm + textBlockMm, scale, labelOriginPx)}
						width={w}
						height={iconsBlockMm * scale}
					>
						<div
							style={{
								display: "flex",
								width: `${w}px`,
								height: `${iconsBlockMm * scale}px`,
								alignItems: "center",
								justifyContent: "center",
								gap: `${0.4 * scale}px`,
								overflow: "hidden",
								boxSizing: "border-box",
								padding: `0 ${0.35 * scale}px`,
							}}
						>
							{symbols.map((id) => {
								const presetId = presetIconIdForCareSymbol(id);
								const side = iconMm * scale;
								return presetId ? (
									<span
										key={id}
										style={{
											width: side,
											height: side,
											flexShrink: 0,
											display: "inline-flex",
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

	const isSize = materialType === "single_end_size_label";
	const primaryMm = isSize ? SCHEMATIC_FONT_MM.sizeLabel : SCHEMATIC_FONT_MM.logoText;
	const secondaryMm = SCHEMATIC_FONT_MM.subtitle;
	const primary = (
		isSize ? (face.sizeLabel ?? face.logoText) : face.logoText
	).trim();
	const secondary = face.subtitle?.trim();

	const secondaryFits =
		secondary &&
		secondaryMm * 1.35 + primaryMm * 1.35 <= innerMm.h &&
		wrapTextLinesMm(secondary, innerMm.w, secondaryMm, 1).length === 1;

	const lines: { text: string; sizeMm: number; fill: string }[] = [
		{ text: primary, sizeMm: primaryMm, fill: "var(--color-ink)" },
	];
	if (secondaryFits && secondary) {
		lines.push({
			text: secondary,
			sizeMm: secondaryMm,
			fill: "var(--color-brown)",
		});
	}

	const gapMm = primaryMm * 1.2;
	const blockMm =
		lines.length === 1
			? primaryMm
			: primaryMm + gapMm + secondaryMm;
	const startMm = innerMm.y + (innerMm.h - blockMm) / 2 + primaryMm * 0.75;

	return (
		<g data-face-preview={faceKind}>
			{lines.map((line, i) => {
				const py = mmToY(
					startMm + (i === 0 ? 0 : primaryMm + gapMm),
					scale,
					labelOriginPx,
				);
				const anchor = i === 0 ? { "data-schematic-primary": "" } : { "data-schematic-secondary": "" };
				return (
					<text
						key={`main-line-${i}`}
						x={cx}
						y={py}
						textAnchor="middle"
						fontSize={line.sizeMm * scale}
						fill={line.fill}
						fontFamily={SCHEMATIC_FONT}
						{...anchor}
					>
						{line.text}
					</text>
				);
			})}
		</g>
	);
}