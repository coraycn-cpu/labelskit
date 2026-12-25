import type { MaterialType, StyleFacePreview } from "../../shared/catalog";
import { presetIconIdForCareSymbol } from "../../shared/care-symbol-glyphs";
import { findCareSymbolDefinition } from "../../shared/care-symbols";
import { PresetIconGlyph } from "./canvas/PresetIconGlyph";

interface LabelFacePreviewDisplayProps {
	materialType: MaterialType;
	face: StyleFacePreview;
	className?: string;
	/** 卡片内较小字号 */
	dense?: boolean;
	/** 后台示意图：横排缩放到给定像素框内 */
	schematic?: boolean;
	/** 示意图主标题字号（px） */
	schematicMarkPx?: number;
	/** 示意图副文案字号（px） */
	schematicMetaPx?: number;
}

export function LabelFacePreviewDisplay({
	materialType,
	face,
	className = "",
	dense = false,
	schematic = false,
	schematicMarkPx = 9,
	schematicMetaPx = 7,
}: LabelFacePreviewDisplayProps) {
	const markClass = schematic
		? "font-display tracking-[0.06em] leading-tight whitespace-nowrap"
		: dense
			? "font-display text-xs tracking-wide"
			: "font-display text-sm tracking-[0.08em]";
	const metaClass = schematic
		? "leading-snug text-ink"
		: dense
			? "text-[length:var(--text-mark)]"
			: "text-[10px] leading-snug";
	const markStyle = schematic
		? { fontSize: schematicMarkPx, maxWidth: "100%" as const }
		: undefined;
	const metaStyle = schematic
		? { fontSize: schematicMetaPx, maxWidth: "100%" as const }
		: undefined;
	const schematicRoot =
		`flex h-full w-full max-h-full max-w-full flex-col items-center justify-center gap-0.5 overflow-hidden text-center ${className}`;

	if (materialType === "single_end_care_label") {
		const symbols = face.careSymbols ?? [];
		const careLines = (face.careTextZh ?? "")
			.split("\n")
			.map((line) => line.trim())
			.filter(Boolean)
			.slice(0, dense ? 3 : 6);
		return (
			<div
				className={
					schematic
						? schematicRoot
						: `flex flex-col items-center gap-1 text-center ${className}`
				}
				data-face-preview="care"
			>
				{face.logoText ? (
					<span className={`${markClass} opacity-90`} style={markStyle}>
						{face.logoText}
					</span>
				) : null}
				{face.composition ? (
					<span
						className={`${metaClass} ${schematic ? "line-clamp-2" : dense ? "line-clamp-2" : ""}`}
						style={metaStyle}
						data-preview-composition=""
					>
						{face.composition}
					</span>
				) : null}
				{careLines.length > 0 ? (
					<div
						className={`${metaClass} ${schematic ? "text-brown line-clamp-2" : dense ? "opacity-80 line-clamp-2" : "opacity-80 whitespace-pre-line"}`}
						style={metaStyle}
						data-preview-care-text=""
					>
						{schematic || dense ? careLines.join(" · ") : careLines.join("\n")}
					</div>
				) : null}
				{symbols.length > 0 ? (
					<div
						className={`mt-0.5 flex flex-wrap items-center justify-center gap-0.5 border-t border-dashed border-current/25 pt-0.5 ${schematic ? "max-w-full" : ""}`}
						data-preview-care-symbols=""
					>
						{symbols.map((id) => {
							const presetId = presetIconIdForCareSymbol(id);
							return presetId ? (
								<span
									key={id}
									className={
										schematic
											? "inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center"
											: "inline-flex h-5 w-5 shrink-0 items-center justify-center"
									}
									title={findCareSymbolDefinition(id)?.label ?? id}
								>
									<PresetIconGlyph
										presetIconId={presetId}
										className="h-full w-full"
									/>
								</span>
							) : null;
						})}
					</div>
				) : null}
			</div>
		);
	}

	if (materialType === "single_end_size_label") {
		return (
			<div
				className={
					schematic
						? schematicRoot
						: `flex flex-col items-center text-center ${className}`
				}
				data-face-preview="size"
			>
				<span className={`${markClass} leading-none`} style={markStyle}>
					{face.sizeLabel ?? face.logoText}
				</span>
				{face.subtitle ? (
					<span
						className={`mt-0.5 ${metaClass} ${schematic ? "text-brown" : ""} opacity-75`}
						style={metaStyle}
					>
						{face.subtitle}
					</span>
				) : null}
			</div>
		);
	}

	return (
		<div
			className={
				schematic
					? schematicRoot
					: `flex flex-col items-center text-center ${className}`
			}
			data-face-preview="main"
		>
			<span className={`${markClass} block`} style={markStyle}>
				{face.logoText}
			</span>
			{face.subtitle ? (
				<span
					className={`mt-0.5 block ${metaClass} ${schematic ? "text-brown" : ""} opacity-75`}
					style={metaStyle}
				>
					{face.subtitle}
				</span>
			) : null}
		</div>
	);
}