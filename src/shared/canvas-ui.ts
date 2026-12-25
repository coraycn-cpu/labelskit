/** Client-only canvas UI state (persisted per project in Phase 3). */

export type CanvasViewMode = "suite" | "item";

/** 轻量预览：规格线稿 vs 实缝/材料填充效果 */
export type PreviewRenderMode = "spec" | "sewn";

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
	/** 实缝效果下是否叠加车缝位辅助区（默认关闭，保持实缝真实感） */
	showSewGuides: boolean;
	/** 轻量编辑预览模式 */
	previewMode: PreviewRenderMode;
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
	showGrid: false,
	showDimensions: true,
	showSewGuides: false,
	previewMode: "sewn",
	viewport: {
		zoom: 1,
		panX: 0,
		panY: 0,
	},
	itemPositions: {},
};

export const CANVAS_PX_PER_MM = 5;
/** Vertical / horizontal ruler gutter — keep wide enough for full tick labels. */
export const CANVAS_RULER_PX = 44;
/** Fixed height of the docked text-style toolbar row above the rulers. */
export const CANVAS_TOOLBAR_PX = 40;
/** Max manual zoom (500%) for inspecting fine labels and small care text. */
export const CANVAS_MAX_ZOOM = 5;
/** Max automatic fit zoom (300%) so single small labels open crisply. */
export const CANVAS_FIT_MAX_ZOOM = 3;
