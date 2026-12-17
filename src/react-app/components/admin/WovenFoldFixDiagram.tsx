import { foldFixDiagram } from "../../../shared/fold-fix-diagram";
import type { FixMethod, WovenFoldMethod } from "../../../shared/woven-taxonomy";
import {
	FIX_METHOD_LABELS,
	WOVEN_FOLD_LABELS,
} from "../../../shared/woven-taxonomy";

interface WovenFoldFixDiagramProps {
	fold: WovenFoldMethod;
	fix: FixMethod;
	className?: string;
}

/** 只读折线 / 车缝 / 热压区域示意 */
export function WovenFoldFixDiagram({
	fold,
	fix,
	className = "",
}: WovenFoldFixDiagramProps) {
	const model = foldFixDiagram(fold, fix);
	const w = 160;
	const h = 96;
	const diagramMuted = model.pairTier === "uncommon";

	return (
		<div
			className={`rounded-[var(--radius-sm)] border border-line bg-paper p-2 ${className}`}
		>
			<p className="mb-1 text-[length:var(--text-mark)] text-brown">
				{WOVEN_FOLD_LABELS[fold]} · {FIX_METHOD_LABELS[fix]}
				{model.pairTier === "recommended" ? (
					<span className="ml-1 text-moss">· 常见搭配</span>
				) : null}
				{model.pairTier === "weak" ? (
					<span className="ml-1 text-ochre">· 较少见</span>
				) : null}
				{model.pairTier === "uncommon" ? (
					<span className="ml-1 text-brick">· 不常见组合</span>
				) : null}
			</p>
			{model.hint ? (
				<p className="mb-1 text-[length:var(--text-meta)] text-brown">
					{model.hint}
				</p>
			) : null}
			<svg
				viewBox={`0 0 ${w} ${h}`}
				width={w}
				height={h}
				aria-hidden
				className={`text-brick ${diagramMuted ? "opacity-60" : ""}`}
			>
				<rect
					x={8}
					y={12}
					width={w - 16}
					height={h - 24}
					fill="none"
					stroke="currentColor"
					strokeWidth={1.2}
					rx={2}
				/>
				{model.endFoldBands ? (
					<>
						<rect
							x={8}
							y={12}
							width={(w - 16) * 0.18}
							height={h - 24}
							fill={
								model.emphasizeEndFoldBands
									? "color-mix(in srgb, currentColor 18%, transparent)"
									: "color-mix(in srgb, currentColor 12%, transparent)"
							}
							stroke="currentColor"
							strokeDasharray="3 2"
							strokeWidth={model.emphasizeEndFoldBands ? 1 : 0.8}
						/>
						<rect
							x={8 + (w - 16) * 0.82}
							y={12}
							width={(w - 16) * 0.18}
							height={h - 24}
							fill={
								model.emphasizeEndFoldBands
									? "color-mix(in srgb, currentColor 18%, transparent)"
									: "color-mix(in srgb, currentColor 12%, transparent)"
							}
							stroke="currentColor"
							strokeDasharray="3 2"
							strokeWidth={model.emphasizeEndFoldBands ? 1 : 0.8}
						/>
					</>
				) : null}
				{model.centerFoldY != null ? (
					<line
						x1={8}
						y1={12 + (h - 24) * model.centerFoldY}
						x2={w - 8}
						y2={12 + (h - 24) * model.centerFoldY}
						stroke="currentColor"
						strokeDasharray="4 3"
						strokeWidth={1}
					/>
				) : null}
				{model.foldLines.map((line, i) => (
					<line
						key={`f-${i}`}
						x1={8 + (w - 16) * line.x1}
						y1={12 + (h - 24) * line.y1}
						x2={8 + (w - 16) * line.x2}
						y2={12 + (h - 24) * line.y2}
						stroke="currentColor"
						strokeDasharray={line.dashed ? "4 3" : undefined}
						strokeWidth={1}
					/>
				))}
				{model.pressZones.map((z, i) => (
					<rect
						key={`p-${i}`}
						x={8 + (w - 16) * z.x}
						y={12 + (h - 24) * z.y}
						width={(w - 16) * z.w}
						height={(h - 24) * z.h}
						fill="color-mix(in srgb, #c47b2c 22%, transparent)"
						stroke="#c47b2c"
						strokeDasharray="3 2"
						strokeWidth={1}
					/>
				))}
				{model.sewLines.map((line, i) => (
					<line
						key={`s-${i}`}
						x1={8 + (w - 16) * line.x1}
						y1={12 + (h - 24) * line.y1}
						x2={8 + (w - 16) * line.x2}
						y2={12 + (h - 24) * line.y2}
						stroke="#2f5d50"
						strokeDasharray={line.dashed ? "4 2" : undefined}
						strokeWidth={line.dashed ? 1 : 1.4}
					/>
				))}
			</svg>
		</div>
	);
}