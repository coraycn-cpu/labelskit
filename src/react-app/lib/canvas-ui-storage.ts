import {
	CANVAS_PX_PER_MM,
	DEFAULT_CANVAS_UI,
	type CanvasUiState,
} from "../../shared/canvas-ui";

const STORAGE_PREFIX = "labelskit:canvas-ui:v1:";

export function canvasStorageKey(projectId: string): string {
	return `${STORAGE_PREFIX}${projectId}`;
}

export function loadCanvasUi(projectId: string): CanvasUiState {
	if (typeof window === "undefined") return DEFAULT_CANVAS_UI;
	try {
		const raw = localStorage.getItem(canvasStorageKey(projectId));
		if (!raw) return { ...DEFAULT_CANVAS_UI };
		const parsed = JSON.parse(raw) as Partial<CanvasUiState>;
		return {
			...DEFAULT_CANVAS_UI,
			...parsed,
			version: 1,
			viewport: {
				...DEFAULT_CANVAS_UI.viewport,
				...(parsed.viewport ?? {}),
			},
		};
	} catch {
		return { ...DEFAULT_CANVAS_UI };
	}
}

export function saveCanvasUi(projectId: string, state: CanvasUiState): void {
	try {
		localStorage.setItem(canvasStorageKey(projectId), JSON.stringify(state));
	} catch {
		/* quota / private mode */
	}
}

export function suiteLayoutOffsetMm(
	index: number,
): { x: number; y: number } {
	const col = index % 3;
	const row = Math.floor(index / 3);
	return { x: 30 + col * 95, y: 35 + row * 75 };
}

export { CANVAS_PX_PER_MM };