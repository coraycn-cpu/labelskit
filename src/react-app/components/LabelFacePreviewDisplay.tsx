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
}

export function LabelFacePreviewDisplay({
	materialType,
	face,
	className = "",
	dense = false,
}: LabelFacePreviewDisplayProps) {
	const markClass = dense
		? "font-display text-xs tracking-wide"
		: "font-display text-sm tracking-[0.08em]";
	const metaClass = dense
		? "text-[length:var(--text-mark)]"
		: "text-[10px] leading-snug";

	if (materialType === "single_end_care_label") {
		const symbols = face.careSymbols ?? [];
		const careLines = (face.careTextZh ?? "")
			.split("\n")
			.map((line) => line.trim())
			.filter(Boolean)
			.slice(0, dense ? 3 : 6);
		return (
			<div
				className={`flex flex-col items-center gap-1 text-center ${className}`}
				data-face-preview="care"
			>
				{face.logoText ? (
					<span className={`${markClass} opacity-90`}>{face.logoText}</span>
				) : null}
				{face.subtitle ? (
					<span className={`${metaClass} text-brown opacity-80`}>
						{face.subtitle}
					</span>
				) : null}
				{face.composition ? (
					<span
						className={`${metaClass} text-ink ${dense ? "line-clamp-2" : ""}`}
						data-preview-composition=""
					>
						{face.composition}
					</span>
				) : null}
				{careLines.length > 0 ? (
					<div
						className={`${metaClass} text-brown ${dense ? "line-clamp-2" : "whitespace-pre-line"}`}
						data-preview-care-text=""
					>
						{dense ? careLines.join(" · ") : careLines.join("\n")}
					</div>
				) : null}
				{symbols.length > 0 ? (
					<div
						className="mt-0.5 flex flex-wrap items-center justify-center gap-1 border-t border-dashed border-line pt-1.5"
						data-preview-care-symbols=""
					>
						{symbols.map((id) => {
							const presetId = presetIconIdForCareSymbol(id);
							return presetId ? (
								<span
									key={id}
									className="inline-flex h-5 w-5 shrink-0 items-center justify-center"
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
				className={`flex flex-col items-center text-center ${className}`}
				data-face-preview="size"
			>
				<span className={`${markClass} leading-none`}>
					{face.sizeLabel ?? face.logoText}
				</span>
				{face.subtitle ? (
					<span className={`mt-1.5 ${metaClass} text-brown opacity-75`}>
						{face.subtitle}
					</span>
				) : null}
			</div>
		);
	}

	return (
		<div className={`text-center ${className}`} data-face-preview="main">
			<span className={`block ${markClass}`}>{face.logoText}</span>
			{face.subtitle ? (
				<span className={`mt-0.5 block ${metaClass} text-brown opacity-75`}>
					{face.subtitle}
				</span>
			) : null}
		</div>
	);
}