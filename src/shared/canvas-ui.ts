/** Client-only canvas UI state (persisted per project in Phase 3). */

export type CanvasViewMode = "suite" | "item";

export interface CanvasViewportState {
	zoom: number;
	panX: number;
	panY: number;
}

/** Per-item canvas placement in mm (suite overview / multi-item). */
export interface CanvasItemPosition {
	xMm: number;
	yMm: number;
}

export interface CanvasUiState {
	version: 1;
	viewMode: CanvasViewMode;
	selectedItemId: string | null;
	leftPanelOpen: boolean;
	rightPanelOpen: boolean;
	showGrid: boolean;
	/** 在每个物料旁显示成品宽×高(mm) 标注 */
	showDimensions: boolean;
	viewport: CanvasViewportState;
	/** Client-only offsets so multi-item layouts do not stack. */
	itemPositions: Record<string, CanvasItemPosition>;
}

export const DEFAULT_CANVAS_UI: CanvasUiState = {
	version: 1,
	viewMode: "item",
	selectedItemId: null,
	leftPanelOpen: true,
	rightPanelOpen: true,
	showGrid: true,
	showDimensions: true,
	viewport: {
		zoom: 1,
		panX: 48,
		panY: 48,
	},
	itemPositions: {},
};

export const CANVAS_PX_PER_MM = 5;
/** Vertical / horizontal ruler gutter — keep wide enough for full tick labels. */
export const CANVAS_RULER_PX = 44;
