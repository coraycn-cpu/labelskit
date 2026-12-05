/** Client-only canvas UI state (persisted per project in Phase 3). */

export type CanvasViewMode = "suite" | "item";

export interface CanvasViewportState {
	zoom: number;
	panX: number;
	panY: number;
}

export interface CanvasUiState {
	version: 1;
	viewMode: CanvasViewMode;
	selectedItemId: string | null;
	leftPanelOpen: boolean;
	rightPanelOpen: boolean;
	showGrid: boolean;
	viewport: CanvasViewportState;
}

export const DEFAULT_CANVAS_UI: CanvasUiState = {
	version: 1,
	viewMode: "item",
	selectedItemId: null,
	leftPanelOpen: false,
	rightPanelOpen: false,
	showGrid: true,
	viewport: {
		zoom: 1,
		panX: 48,
		panY: 48,
	},
};

export const CANVAS_PX_PER_MM = 5;
export const CANVAS_RULER_PX = 28;