import {
	GUIDE_COLORS,
	GUIDE_LEGEND_ITEMS,
	type GuideLegendKey,
} from "../../shared/guide-legend";

interface GuideLegendProps {
	/** 仅展示当前视图相关的图例项（缺省全部 5 项） */
	keys?: readonly GuideLegendKey[];
	compact?: boolean;
	className?: string;
}

function LegendSwatch({ itemKey }: { itemKey: GuideLegendKey }) {
	switch (itemKey) {
		case "seam":
			return (
				<svg width="20" height="10" viewBox="0 0 20 10" aria-hidden className="shrink-0">
					<rect x="0.5" y="1" width="19" height="8" fill={GUIDE_COLORS.seam.fill} />
					<line
						x1="1"
						y1="5"
						x2="19"
						y2="5"
						stroke={GUIDE_COLORS.seam.stroke}
						strokeWidth="1.2"
						strokeDasharray={GUIDE_COLORS.seam.dasharray}
					/>
				</svg>
			);
		case "stitch":
			return (
				<svg width="20" height="10" viewBox="0 0 20 10" aria-hidden className="shrink-0">
					<line
						x1="1"
						y1="5"
						x2="19"
						y2="5"
						stroke={GUIDE_COLORS.stitch.stroke}
						strokeWidth="1.4"
						strokeDasharray={GUIDE_COLORS.stitch.dasharray}
						strokeLinecap="round"
					/>
				</svg>
			);
		case "fold":
			return (
				<svg width="20" height="10" viewBox="0 0 20 10" aria-hidden className="shrink-0">
					<line
						x1="1"
						y1="5"
						x2="19"
						y2="5"
						stroke={GUIDE_COLORS.fold.stroke}
						strokeWidth="1.4"
						strokeDasharray={GUIDE_COLORS.fold.dasharray}
					/>
				</svg>
			);
		case "pip":
			return (
				<svg width="20" height="10" viewBox="0 0 20 10" aria-hidden className="shrink-0">
					<line
						x1="1"
						y1="5"
						x2="19"
						y2="5"
						stroke={GUIDE_COLORS.pip.stroke}
						strokeWidth="1.2"
						strokeDasharray={GUIDE_COLORS.pip.dasharray}
					/>
				</svg>
			);
		case "safeArea":
			return (
				<svg width="20" height="10" viewBox="0 0 20 10" aria-hidden className="shrink-0">
					<rect
						x="1"
						y="1"
						width="18"
						height="8"
						fill="none"
						stroke={GUIDE_COLORS.safeArea.stroke}
						strokeWidth="1.1"
						strokeDasharray={GUIDE_COLORS.safeArea.dasharray}
					/>
				</svg>
			);
	}
}

/**
 * 全局统一的工艺辅助线图例说明（明示不随成品印制，与可编辑打印内容区分）。
 */
export function GuideLegend({
	keys,
	compact = false,
	className = "",
}: GuideLegendProps) {
	const items = keys
		? GUIDE_LEGEND_ITEMS.filter((item) => keys.includes(item.key))
		: GUIDE_LEGEND_ITEMS;

	return (
		<div
			data-guide-legend
			className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[length:var(--text-mark)] text-brown ${
				compact ? "text-[11px]" : ""
			} ${className}`}
			aria-label="工艺辅助线图例（不印制）"
		>
			<span className="shrink-0 font-medium text-ink/80">
				辅助线图例（不印制）：
			</span>
			{items.map((item) => (
				<span
					key={item.key}
					title={item.hint}
					className="inline-flex shrink-0 items-center gap-1"
				>
					<LegendSwatch itemKey={item.key} />
					<span className="font-medium text-ink">{item.label}</span>
					{!compact ? (
						<span className="text-brown/80">{item.hint}</span>
					) : null}
				</span>
			))}
		</div>
	);
}
