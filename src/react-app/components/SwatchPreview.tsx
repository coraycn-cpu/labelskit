import { resolveBlankLabelFacePreview } from "../../shared/blank-label-face-preview";
import type { MaterialType, StyleFacePreview, StylePreview } from "../../shared/catalog";
import {
	computeSewGuideGeometryMm,
	resolveFixMethodForItem,
} from "../../shared/sew-guide-geometry";
import {
	defaultTemplateSewingSpec,
	parseSizeLabelMm,
} from "../../shared/sewing-spec";
import type { FixMethod } from "../../shared/woven-taxonomy";
import { LabelFacePreviewDisplay } from "./LabelFacePreviewDisplay";
import { SewGuideOverlaySvg } from "./SewGuideOverlaySvg";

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
	fixMethod?: FixMethod;
	sizeLabel?: string;
	dimensionsMm?: { widthMm: number; heightMm: number };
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
	fixMethod,
	sizeLabel,
	dimensionsMm,
}: SwatchPreviewProps) {
	const surface = labelTone[preview.tone];
	const dark = isDarkTone(preview.tone);
	const resolvedFace =
		face ??
		resolveBlankLabelFacePreview(
			kind as MaterialType,
			preview.brandMark,
			undefined,
			preview,
		);

	if (kind === "suite") {
		const careGeom = computeSewGuideGeometryMm({
			widthMm: 22,
			heightMm: 60,
			fixMethod: "top_sew",
		});
		const mainGeom = computeSewGuideGeometryMm({
			widthMm: 50,
			heightMm: 18,
			fixMethod: "top_sew",
		});
		return (
			<div
				className={`relative flex h-40 items-center justify-center overflow-hidden border-b border-line p-4 ${backdropTone[preview.tone]}`}
			>
				{badge ? (
					<span className="absolute left-2.5 top-2.5 z-10 rounded-[var(--radius-sm)] border border-line bg-paper px-1.5 py-0.5 text-[length:var(--text-mark)] text-brown">
						{badge}
					</span>
				) : null}
				<div className="relative flex items-center justify-center">
					<div
						className={`relative isolate -mr-4 -rotate-3 overflow-hidden border px-3 py-5 opacity-90 ${surface}`}
					>
						<TextureLayer url={secondaryTextureUrl ?? materialTextureUrl} dark={dark} />
						<SewGuideOverlaySvg
							geometry={careGeom}
							widthMm={22}
							heightMm={60}
							pixelWidth={56}
							pixelHeight={72}
							darkSurface={dark}
							showSeamGuides={false}
							zIndexClass="z-10"
						/>
						<span className="relative z-20 block text-[length:var(--text-mark)] opacity-80">
							CARE
						</span>
					</div>
					<div
						className={`relative isolate z-10 min-w-[8.5rem] overflow-hidden border px-4 py-3 text-center ${surface}`}
					>
						<TextureLayer url={materialTextureUrl} dark={dark} />
						<SewGuideOverlaySvg
							geometry={mainGeom}
							widthMm={50}
							heightMm={18}
							pixelWidth={140}
							pixelHeight={56}
							darkSurface={dark}
							showSeamGuides={false}
							zIndexClass="z-10"
						/>
						<span className="relative z-20 block font-display text-sm tracking-wide">
							{preview.brandMark}
						</span>
						{preview.subtitle ? (
							<span className="relative z-20 mt-1 block text-[length:var(--text-mark)] opacity-80">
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
			</div>
		);
	}

	const fallbackSpec = defaultTemplateSewingSpec(kind);
	const parsed = dimensionsMm ?? parseSizeLabelMm(sizeLabel);
	const widthMm = Math.max(1, parsed?.widthMm ?? fallbackSpec.finishedWidthMm);
	const heightMm = Math.max(1, parsed?.heightMm ?? fallbackSpec.finishedHeightMm);
	const resolvedFix = resolveFixMethodForItem(kind, fixMethod);
	const sewGeom = computeSewGuideGeometryMm({
		widthMm,
		heightMm,
		fixMethod: resolvedFix,
	});
	const maxW = 200;
	const maxH = 112;
	let scale = Math.min(maxW / widthMm, maxH / heightMm);
	const minDim = Math.min(widthMm, heightMm);
	if (minDim * scale < 34) {
		scale = Math.min(34 / minDim, maxW / widthMm, maxH / heightMm);
	}
	const boxW = Math.round(widthMm * scale * 10) / 10;
	const boxH = Math.round(heightMm * scale * 10) / 10;

	const isNarrow = boxW < 84;
	const stitchTopPx = sewGeom.stitchLines.some((l) => l.side === "top")
		? Math.ceil(sewGeom.stitchInsetMm * scale) + 3
		: 0;
	const stitchSidePx = sewGeom.stitchLines.some(
		(l) => l.side === "left" || l.side === "right",
	)
		? Math.ceil(sewGeom.stitchInsetMm * scale) + 3
		: 0;
	const padTop = Math.max(isNarrow ? 4 : 6, stitchTopPx);
	const padSide = Math.max(isNarrow ? 4 : 10, stitchSidePx);

	return (
		<div
			className={`relative flex h-40 items-center justify-center overflow-hidden border-b border-line p-4 ${backdropTone[preview.tone]}`}
		>
			{badge ? (
				<span className="absolute left-2.5 top-2.5 z-10 rounded-[var(--radius-sm)] border border-line bg-paper px-1.5 py-0.5 text-[length:var(--text-mark)] text-brown">
					{badge}
				</span>
			) : null}
			<div
				data-swatch-label-box=""
				className={`relative isolate flex items-center justify-center overflow-hidden border text-center ${surface}`}
				style={{
					width: boxW,
					height: boxH,
					paddingTop: padTop,
					paddingBottom: isNarrow ? 4 : 6,
					paddingLeft: padSide,
					paddingRight: padSide,
				}}
			>
				<TextureLayer url={materialTextureUrl} dark={dark} />
				<SewGuideOverlaySvg
					geometry={sewGeom}
					widthMm={widthMm}
					heightMm={heightMm}
					pixelWidth={boxW}
					pixelHeight={boxH}
					darkSurface={dark}
					showSeamGuides={false}
					zIndexClass="z-10"
				/>
				<div
					data-swatch-content=""
					className="relative z-20 flex h-full w-full max-h-full max-w-full flex-col items-center justify-center overflow-hidden"
				>
					<LabelFacePreviewDisplay
						materialType={kind}
						face={resolvedFace}
						dense={
							kind === "single_end_care_label" ||
							kind === "single_end_size_label" ||
							boxH < 56 ||
							isNarrow
						}
					/>
				</div>
			</div>
		</div>
	);
}
