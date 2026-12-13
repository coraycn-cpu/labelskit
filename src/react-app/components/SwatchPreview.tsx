import type { MaterialType, StylePreview } from "../../shared/catalog";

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
	kind?: SwatchKind;
	badge?: string;
}

export function SwatchPreview({
	preview,
	kind = "single_end_care_label",
	badge,
}: SwatchPreviewProps) {
	const surface = labelTone[preview.tone];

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
						className={`-mr-4 -rotate-3 border px-3 py-5 opacity-80 ${surface}`}
					>
						<span className="block text-[length:var(--text-mark)] opacity-75">
							CARE
						</span>
						<span className="mt-2 block h-px w-8 border-t border-dashed border-brick/70" />
					</div>
					<div
						className={`relative z-10 min-w-[8.5rem] border px-4 py-3 text-center ${surface}`}
					>
						<span className="block border-t border-dashed border-brick/70 pb-1.5" />
						<span className="block font-display text-sm tracking-wide">
							{preview.brandMark}
						</span>
						{preview.subtitle ? (
							<span className="mt-1 block text-[length:var(--text-mark)] opacity-80">
								{preview.subtitle}
							</span>
						) : null}
					</div>
					<div
						className={`-ml-3 rotate-3 border px-2 py-3 text-center opacity-85 ${surface}`}
					>
						<span className="block text-[length:var(--text-mark)]">M</span>
					</div>
				</div>
			) : kind === "double_end_main_label" ? (
				<div
					className={`relative flex min-w-[11rem] max-w-[85%] items-center justify-center border px-5 py-3 ${surface}`}
				>
					<span className="absolute inset-y-0 left-2 border-l border-dashed border-brick/75" />
					<span className="absolute inset-y-0 right-2 border-r border-dashed border-brick/75" />
					<div className="text-center">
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
					className={`relative flex w-16 flex-col items-center border px-2 pb-3 pt-4 text-center ${surface}`}
				>
					<span className="absolute inset-x-1 top-1.5 border-t border-dashed border-brick/80" />
					<span className="font-display text-base leading-none">
						{preview.brandMark}
					</span>
					{preview.subtitle ? (
						<span className="mt-1.5 text-[length:var(--text-mark)] opacity-75">
							{preview.subtitle}
						</span>
					) : null}
				</div>
			) : kind === "single_end_main_label" ? (
				<div
					className={`relative flex min-w-[11rem] max-w-[85%] items-center justify-center border px-5 py-3 ${surface}`}
				>
					<span className="absolute inset-x-2 top-1.5 border-t border-dashed border-brick/75" />
					<div className="text-center">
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
			) : (
				<div
					className={`relative flex w-32 flex-col items-center border px-3 pb-3 pt-4 text-center ${surface}`}
				>
					<span className="absolute inset-x-1.5 top-1.5 border-t border-dashed border-brick/80" />
					<span className="font-display text-xs tracking-wide">
						{preview.brandMark}
					</span>
					{preview.subtitle ? (
						<span className="mt-1 text-[length:var(--text-mark)] opacity-80">
							{preview.subtitle}
						</span>
					) : null}
					<span className="mt-2.5 block w-full border-t border-dashed border-line pt-1.5 text-[length:var(--text-mark)] opacity-60">
						30° · ✕ · ⏀
					</span>
				</div>
			)}
		</div>
	);
}
