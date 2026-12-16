/**
 * 六种折叠 × 四种固定的只读线稿数据（标面坐标 0–1）。
 */

import type { FixMethod, WovenFoldMethod } from "./woven-taxonomy";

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

export interface FoldFixDiagramModel {
	foldLines: DiagramLine[];
	sewLines: DiagramLine[];
	pressZones: DiagramRect[];
	endFoldBands?: { left: boolean; right: boolean };
	centerFoldY?: number;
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

	switch (fold) {
		case "straight_cut":
			break;
		case "end_fold":
			foldLines.push(
				{ x1: 0.18, y1: 0, x2: 0.18, y2: 1, dashed: true },
				{ x1: 0.82, y1: 0, x2: 0.82, y2: 1, dashed: true },
			);
			endFoldBands = { left: true, right: true };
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
			endFoldBands = { left: true, right: true };
			break;
		case "manhattan_fold":
			foldLines.push(
				{ x1: 0.25, y1: 0, x2: 0.25, y2: 1, dashed: true },
				{ x1: 0.75, y1: 0, x2: 0.75, y2: 1, dashed: true },
			);
			endFoldBands = { left: true, right: true };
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
			x: 0.08,
			y: 0.12,
			w: 0.84,
			h: 0.76,
			filled: true,
			dashed: true,
		});
	} else {
		switch (fix) {
			case "double_end_sew":
				sewLines.push(
					{ x1: 0.05, y1: 0.35, x2: 0.05, y2: 0.65 },
					{ x1: 0.95, y1: 0.35, x2: 0.95, y2: 0.65 },
				);
				break;
			case "top_sew":
				sewLines.push({ x1: 0.12, y1: 0.08, x2: 0.88, y2: 0.08 });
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

	return { foldLines, sewLines, pressZones, endFoldBands, centerFoldY };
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