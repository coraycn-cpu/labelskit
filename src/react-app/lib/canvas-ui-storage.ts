import {
	CANVAS_PX_PER_MM,
	DEFAULT_CANVAS_UI,
	type CanvasItemPosition,
	type CanvasUiState,
} from "../../shared/canvas-ui";

const STORAGE_PREFIX = "labelskit:canvas-ui:v1:";

export function canvasStorageKey(projectId: string): string {
	return `${STORAGE_PREFIX}${projectId}`;
}

export function loadCanvasUi(projectId: string): CanvasUiState {
	if (typeof window === "undefined") return { ...DEFAULT_CANVAS_UI };
	const narrow = window.innerWidth < 768;
	const defaults = narrow
		? { ...DEFAULT_CANVAS_UI, leftPanelOpen: false, rightPanelOpen: false }
		: DEFAULT_CANVAS_UI;
	try {
		const raw = localStorage.getItem(canvasStorageKey(projectId));
		if (!raw) return { ...defaults };
		const parsed = JSON.parse(raw) as Partial<CanvasUiState>;
		return {
			...defaults,
			...parsed,
			version: 1,
			leftPanelOpen: narrow
				? false
				: (parsed.leftPanelOpen ?? DEFAULT_CANVAS_UI.leftPanelOpen),
			rightPanelOpen: narrow
				? false
				: (parsed.rightPanelOpen ?? DEFAULT_CANVAS_UI.rightPanelOpen),
			showGrid: parsed.showGrid ?? DEFAULT_CANVAS_UI.showGrid,
			showDimensions:
				parsed.showDimensions ?? DEFAULT_CANVAS_UI.showDimensions,
			showSewGuides:
				parsed.showSewGuides ?? DEFAULT_CANVAS_UI.showSewGuides,
			previewMode:
				parsed.previewMode === "spec" || parsed.previewMode === "sewn"
					? parsed.previewMode
					: DEFAULT_CANVAS_UI.previewMode,
			itemPositions: sanitizeItemPositions(parsed.itemPositions),
			viewport: {
				...DEFAULT_CANVAS_UI.viewport,
				...(parsed.viewport ?? {}),
				...(narrow
					? { zoom: Math.min(parsed.viewport?.zoom ?? 0.8, 0.85) }
					: {}),
			},
		};
	} catch {
		return { ...defaults };
	}
}

export function saveCanvasUi(projectId: string, state: CanvasUiState): void {
	try {
		localStorage.setItem(canvasStorageKey(projectId), JSON.stringify(state));
	} catch {
		/* quota / private mode */
	}
}

function sanitizeItemPositions(
	raw: CanvasUiState["itemPositions"] | undefined,
): Record<string, CanvasItemPosition> {
	if (!raw || typeof raw !== "object") return {};
	const out: Record<string, CanvasItemPosition> = {};
	for (const [id, pos] of Object.entries(raw)) {
		if (!pos || typeof pos !== "object") continue;
		const xMm = Number(pos.xMm);
		const yMm = Number(pos.yMm);
		if (!Number.isFinite(xMm) || !Number.isFinite(yMm)) continue;
		out[id] = { xMm, yMm };
	}
	return out;
}

/** Default grid slot for suite overview (mm). Wider gaps avoid typical label overlap. */
export function suiteLayoutOffsetMm(index: number): { x: number; y: number } {
	const col = index % 3;
	const row = Math.floor(index / 3);
	return { x: 24 + col * 120, y: 28 + row * 110 };
}

function posKey(p: CanvasItemPosition): string {
	return `${Math.round(p.xMm * 10) / 10},${Math.round(p.yMm * 10) / 10}`;
}

/**
 * Ensure every item has a unique canvas offset. Missing ids get the next free
 * suite-grid slot; removed ids are pruned.
 */
export function ensureItemPositions(
	itemIds: string[],
	existing: Record<string, CanvasItemPosition>,
): Record<string, CanvasItemPosition> {
	const next: Record<string, CanvasItemPosition> = {};
	const used = new Set<string>();

	for (const id of itemIds) {
		const prev = existing[id];
		if (prev) {
			next[id] = prev;
			used.add(posKey(prev));
		}
	}

	let slot = 0;
	for (const id of itemIds) {
		if (next[id]) continue;
		let pos = suiteLayoutOffsetMm(slot);
		let guard = 0;
		while (used.has(posKey({ xMm: pos.x, yMm: pos.y })) && guard < 64) {
			slot += 1;
			pos = suiteLayoutOffsetMm(slot);
			guard += 1;
		}
		const placed = { xMm: pos.x, yMm: pos.y };
		next[id] = placed;
		used.add(posKey(placed));
		slot += 1;
	}

	return next;
}

export { CANVAS_PX_PER_MM };
