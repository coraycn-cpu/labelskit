import {
	CANVAS_FIT_MAX_ZOOM,
	CANVAS_PX_PER_MM,
	type CanvasItemPosition,
} from "../../shared/canvas-ui";
import type { DesignItemRecord } from "../../shared/design";
import { SUITE_ROLE_ORDER, suiteRoleFor } from "../../shared/suite-roles";

const GAP_MM = 18;
const START = { xMm: 12, yMm: 14 };

export function placeWorkbenchItems(
	items: DesignItemRecord[],
	existing: Record<string, CanvasItemPosition> = {},
): Record<string, CanvasItemPosition> {
	const placed: Record<string, CanvasItemPosition> = {};
	const order = [...items].sort((a, b) =>
		SUITE_ROLE_ORDER.indexOf(suiteRoleFor(a.materialType)) -
		SUITE_ROLE_ORDER.indexOf(suiteRoleFor(b.materialType)));
	const boxes: { x: number; y: number; w: number; h: number }[] = [];
	for (const item of order) {
		const pos = existing[item.id];
		if (!pos || !Number.isFinite(pos.xMm) || !Number.isFinite(pos.yMm)) continue;
		placed[item.id] = pos;
		boxes.push({
			x: pos.xMm, y: pos.yMm,
			w: item.params.finishedWidthMm, h: item.params.finishedHeightMm,
		});
	}
	for (const item of order) {
		if (placed[item.id]) continue;
		const w = item.params.finishedWidthMm;
		const h = item.params.finishedHeightMm;
		let x = START.xMm;
		const y = START.yMm;
		for (;;) {
			const overlaps = boxes.filter((box) =>
				x < box.x + box.w + GAP_MM && x + w + GAP_MM > box.x &&
				y < box.y + box.h + GAP_MM && y + h + GAP_MM > box.y);
			if (!overlaps.length) break;
			x = Math.max(...overlaps.map((box) => box.x + box.w + GAP_MM));
		}
		placed[item.id] = { xMm: x, yMm: y };
		boxes.push({ x, y, w, h });
	}
	return placed;
}

export function fitWorkbenchItems(
	items: DesignItemRecord[],
	positions: Record<string, CanvasItemPosition>,
	view: { width: number; height: number },
	showDimensions: boolean,
	opts?: { lockOrigin?: boolean },
) {
	if (!items.length || view.width <= 0 || view.height <= 0) return null;
	const content = items.map((item) => {
		const pos = positions[item.id] ?? START;
		return [
			pos.xMm, pos.yMm,
			pos.xMm + item.params.finishedWidthMm + (showDimensions ? 19 : 0),
			pos.yMm + item.params.finishedHeightMm,
		] as const;
	});
	const s = CANVAS_PX_PER_MM;
	const minLeftMm = Math.min(...content.map((box) => box[0]));
	const minTopMm = Math.min(...content.map((box) => box[1]));
	const right = Math.max(...content.map((box) => box[2])) * s;
	const bottom = Math.max(...content.map((box) => box[3])) * s;
	if (opts?.lockOrigin !== false && minLeftMm >= 0 && minTopMm >= 0) {
		const zoom = Math.min(
			CANVAS_FIT_MAX_ZOOM,
			(view.width * 0.94) / Math.max(1, right),
			(view.height * 0.9) / Math.max(1, bottom),
		);
		return {
			zoom,
			panX: 0,
			panY: 0,
		};
	}
	const left = minLeftMm * s;
	const top = minTopMm * s;
	const zoom = Math.min(
		CANVAS_FIT_MAX_ZOOM,
		(view.width * 0.82) / Math.max(1, right - left),
		(view.height * 0.76) / Math.max(1, bottom - top),
	);
	return {
		zoom,
		panX: Math.round(view.width / 2 - (left + right) * zoom / 2),
		panY: Math.round(view.height / 2 - (top + bottom) * zoom / 2),
	};
}
