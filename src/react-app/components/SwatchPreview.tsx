import { resolveBlankLabelFacePreview } from "../../shared/blank-label-face-preview";
import type { MaterialType, StyleFacePreview, StylePreview } from "../../shared/catalog";
import { LabelFacePreviewDisplay } from "./LabelFacePreviewDisplay";

const backdropTone: Record<StylePreview["tone"], string> = {
	paper: "bg-linen",
	ink: "bg-ink/90",
	linen: "bg-ai/50",
	moss: "bg-moss/20",
	ochre: "bg-ochre/20",
};

const labelTone: Record<StylePreview["tone"], string> = {
	paper: "border-brown/60 bg-paper text-ink",
	ink: "border-paper/35 bg-ink text-paper",
	linen: "border-brown/50 bg-linen text-brown",
	moss: "border-paper/35 bg-moss text-paper",
	ochre: "border-paper/35 bg-ochre text-paper",
};

type SwatchKind = MaterialType | "suite";

interface SwatchPreviewProps {
	preview: StylePreview;
	face?: StyleFacePreview;
	kind?: SwatchKind;
	badge?: string;
	materialTextureUrl?: string;
	secondaryTextureUrl?: string;
}

function isDarkTone(tone: StylePreview["tone"]): boolean {
	return tone === "ink" || tone === "moss" || tone === "ochre";
}

function TextureLayer({
	url,
	dark,
}: {
	url?: string;
	dark: boolean;
}) {
	if (!url) return null;
	return (
		<div
			data-swatch-material-texture
			data-texture-url={url}
			aria-hidden
			className="pointer-events-none absolute inset-0"
			style={{
				backgroundImage: `url(${url})`,
				backgroundSize: "cover",
				backgroundPosition: "center",
				mixBlendMode: dark ? "soft-light" : "multiply",
				opacity: dark ? 0.36 : 0.6,
			}}
		/>
	);
}

export function SwatchPreview({
	preview,
	face,
	kind = "single_end_care_label",
	badge,
	materialTextureUrl,
	secondaryTextureUrl,
}: SwatchPreviewProps) {
	const surface = labelTone[preview.tone];
	const dark = isDarkTone(preview.tone);
	const resolvedFace =
		face ?? resolveBlankLabelFacePreview(kind as MaterialType, preview.brandMark, undefined, preview);

	return (
		<div
			className={`relative flex h-40 items-center justify-center overflow-hidden border-b border-line p-4 ${backdropTone[preview.tone]}`}
		>
			{badge ? (
				<span className="absolute left-2.5 top-2.5 z-10 rounded-[var(--radius-sm)] border border-line bg-paper px-1.5 py-0.5 text-[length:var(--text-mark)] text-brown">
					{badge}
				</span>
			) : null}

			{kind === "suite" ? (
				<div className="relative flex items-center justify-center">
					<div
						className={`relative isolate -mr-4 -rotate-3 overflow-hidden border px-3 py-5 opacity-90 ${surface}`}
					>
						<TextureLayer url={secondaryTextureUrl ?? materialTextureUrl} dark={dark} />
						<span className="relative z-10 block text-[length:var(--text-mark)] opacity-80">
							CARE
						</span>
						<span className="relative z-10 mt-2 block h-px w-8 border-t border-dashed border-brick/70" />
					</div>
					<div
						className={`relative isolate z-10 min-w-[8.5rem] overflow-hidden border px-4 py-3 text-center ${surface}`}
					>
						<TextureLayer url={materialTextureUrl} dark={dark} />
						<span className="relative z-10 block border-t border-dashed border-brick/70 pb-1.5" />
						<span className="relative z-10 block font-display text-sm tracking-wide">
							{preview.brandMark}
						</span>
						{preview.subtitle ? (
							<span className="relative z-10 mt-1 block text-[length:var(--text-mark)] opacity-80">
								{preview.subtitle}
							</span>
						) : null}
					</div>
					<div
						className={`relative isolate -ml-3 rotate-3 overflow-hidden border px-2 py-3 text-center opacity-95 ${surface}`}
					>
						<TextureLayer url={materialTextureUrl} dark={dark} />
						<span className="relative z-10 block text-[length:var(--text-mark)]">M</span>
					</div>
				</div>
			) : kind === "double_end_main_label" ? (
				<div
					className={`relative isolate flex min-w-[11rem] max-w-[85%] items-center justify-center overflow-hidden border px-5 py-3 ${surface}`}
				>
					<TextureLayer url={materialTextureUrl} dark={dark} />
					<span className="absolute inset-y-0 left-2 z-10 border-l border-dashed border-brick/75" />
					<span className="absolute inset-y-0 right-2 z-10 border-r border-dashed border-brick/75" />
					<div className="relative z-10 text-center">
						<span className="block font-display text-sm tracking-[0.08em]">
							{preview.brandMark}
						</span>
						{preview.subtitle ? (
							<span className="mt-0.5 block text-[length:var(--text-mark)] opacity-75">
								{preview.subtitle}
							</span>
						) : null}
					</div>
				</div>
			) : kind === "single_end_size_label" ? (
				<div
					className={`relative isolate flex w-16 flex-col items-center overflow-hidden border px-2 pb-3 pt-4 text-center ${surface}`}
				>
					<TextureLayer url={materialTextureUrl} dark={dark} />
					<span className="absolute inset-x-1 top-1.5 z-10 border-t border-dashed border-brick/80" />
					<div className="relative z-10">
						<LabelFacePreviewDisplay
							materialType="single_end_size_label"
							face={resolvedFace}
							dense
						/>
					</div>
				</div>
			) : kind === "single_end_main_label" ? (
				<div
					className={`relative isolate flex min-w-[11rem] max-w-[85%] items-center justify-center overflow-hidden border px-5 py-3 ${surface}`}
				>
					<TextureLayer url={materialTextureUrl} dark={dark} />
					<span className="absolute inset-x-2 top-1.5 z-10 border-t border-dashed border-brick/75" />
					<div className="relative z-10">
						<LabelFacePreviewDisplay
							materialType="single_end_main_label"
							face={resolvedFace}
						/>
					</div>
				</div>
			) : (
				<div
					className={`relative isolate flex w-32 flex-col items-center overflow-hidden border px-3 pb-3 pt-4 text-center ${surface}`}
				>
					<TextureLayer url={materialTextureUrl} dark={dark} />
					<span className="absolute inset-x-1.5 top-1.5 z-10 border-t border-dashed border-brick/80" />
					<div className="relative z-10">
						<LabelFacePreviewDisplay
							materialType="single_end_care_label"
							face={resolvedFace}
							dense
						/>
					</div>
				</div>
			)}
		</div>
	);
}
