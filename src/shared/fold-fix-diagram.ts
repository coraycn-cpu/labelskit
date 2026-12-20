/**
 * 六种折叠 × 固定方式的只读线稿数据（标面坐标 0–1）。
 */

import type { FixMethod, WovenFoldMethod } from "./woven-taxonomy";
import {
	foldFixPairHint,
	isRecommendedFix,
	isWeakRecommendedFix,
} from "./woven-taxonomy";

export type DiagramLine = {
	x1: number;
	y1: number;
	x2: number;
	y2: number;
	dashed?: boolean;
};

export type DiagramRect = {
	x: number;
	y: number;
	w: number;
	h: number;
	filled?: boolean;
	dashed?: boolean;
};

export type FoldFixPairTier = "recommended" | "weak" | "uncommon";

export interface FoldFixDiagramModel {
	foldLines: DiagramLine[];
	sewLines: DiagramLine[];
	pressZones: DiagramRect[];
	endFoldBands?: { left: boolean; right: boolean };
	centerFoldY?: number;
	pairTier: FoldFixPairTier;
	hint: string | null;
	emphasizeEndFoldBands: boolean;
}

export function foldFixDiagram(
	fold: WovenFoldMethod,
	fix: FixMethod,
): FoldFixDiagramModel {
	const foldLines: DiagramLine[] = [];
	const sewLines: DiagramLine[] = [];
	const pressZones: DiagramRect[] = [];
	let endFoldBands: FoldFixDiagramModel["endFoldBands"];
	let centerFoldY: number | undefined;

	const showDoubleEndEars =
		fix === "double_end_sew" &&
		(fold === "end_fold" || fold === "loop_fold" || fold === "manhattan_fold");
	const uncommonPair =
		!isRecommendedFix(fold, fix) && !isWeakRecommendedFix(fold, fix);

	switch (fold) {
		case "straight_cut":
			break;
		case "end_fold":
			foldLines.push(
				{ x1: 0.18, y1: 0, x2: 0.18, y2: 1, dashed: true },
				{ x1: 0.82, y1: 0, x2: 0.82, y2: 1, dashed: true },
			);
			if (showDoubleEndEars) {
				endFoldBands = { left: true, right: true };
			}
			break;
		case "center_fold":
			centerFoldY = 0.5;
			foldLines.push({ x1: 0, y1: 0.5, x2: 1, y2: 0.5, dashed: true });
			break;
		case "loop_fold":
			foldLines.push(
				{ x1: 0.15, y1: 0.08, x2: 0.15, y2: 0.92, dashed: true },
				{ x1: 0.85, y1: 0.08, x2: 0.85, y2: 0.92, dashed: true },
			);
			if (showDoubleEndEars) {
				endFoldBands = { left: true, right: true };
			}
			break;
		case "manhattan_fold":
			foldLines.push(
				{ x1: 0.25, y1: 0, x2: 0.25, y2: 1, dashed: true },
				{ x1: 0.75, y1: 0, x2: 0.75, y2: 1, dashed: true },
			);
			if (showDoubleEndEars) {
				endFoldBands = { left: true, right: true };
			}
			break;
		case "m_fold":
			foldLines.push(
				{ x1: 0.22, y1: 0, x2: 0.22, y2: 1, dashed: true },
				{ x1: 0.5, y1: 0, x2: 0.5, y2: 1, dashed: true },
				{ x1: 0.78, y1: 0, x2: 0.78, y2: 1, dashed: true },
			);
			break;
	}

	if (fix === "heat_press") {
		pressZones.push({
			x: 0.1,
			y: 0.14,
			w: 0.8,
			h: 0.72,
			filled: true,
			dashed: true,
		});
	} else {
		switch (fix) {
			case "double_end_sew":
				if (showDoubleEndEars) {
					sewLines.push(
						{ x1: 0.05, y1: 0.28, x2: 0.05, y2: 0.72 },
						{ x1: 0.95, y1: 0.28, x2: 0.95, y2: 0.72 },
					);
				} else {
					sewLines.push(
						{
							x1: 0.05,
							y1: 0.35,
							x2: 0.05,
							y2: 0.65,
							dashed: uncommonPair,
						},
						{
							x1: 0.95,
							y1: 0.35,
							x2: 0.95,
							y2: 0.65,
							dashed: uncommonPair,
						},
					);
				}
				break;
			case "top_sew":
				if (fold === "center_fold" || fold === "m_fold") {
					sewLines.push({ x1: 0.12, y1: 0.52, x2: 0.88, y2: 0.52 });
				} else {
					sewLines.push({ x1: 0.12, y1: 0.08, x2: 0.88, y2: 0.08 });
				}
				break;
			case "bottom_sew":
				sewLines.push({
					x1: 0.12,
					y1: 0.92,
					x2: 0.88,
					y2: 0.92,
					dashed: uncommonPair,
				});
				break;
			case "left_end_sew":
				sewLines.push({
					x1: 0.08,
					y1: 0.18,
					x2: 0.08,
					y2: 0.82,
					dashed: uncommonPair,
				});
				break;
			case "right_end_sew":
				sewLines.push({
					x1: 0.92,
					y1: 0.18,
					x2: 0.92,
					y2: 0.82,
					dashed: uncommonPair,
				});
				break;
			case "four_side_sew":
				sewLines.push(
					{ x1: 0.1, y1: 0.1, x2: 0.9, y2: 0.1 },
					{ x1: 0.9, y1: 0.1, x2: 0.9, y2: 0.9 },
					{ x1: 0.9, y1: 0.9, x2: 0.1, y2: 0.9 },
					{ x1: 0.1, y1: 0.9, x2: 0.1, y2: 0.1 },
				);
				break;
		}
	}

	const pairTier: FoldFixPairTier = isRecommendedFix(fold, fix)
		? "recommended"
		: isWeakRecommendedFix(fold, fix)
			? "weak"
			: "uncommon";

	return {
		foldLines,
		sewLines,
		pressZones,
		endFoldBands,
		centerFoldY,
		pairTier,
		hint: foldFixPairHint(fold, fix),
		emphasizeEndFoldBands: isDoubleEndFoldVisual(fold, fix),
	};
}

export function isDoubleEndFoldVisual(
	fold: WovenFoldMethod,
	fix: FixMethod,
): boolean {
	return (
		fix === "double_end_sew" &&
		(fold === "end_fold" || fold === "loop_fold" || fold === "manhattan_fold")
	);
}