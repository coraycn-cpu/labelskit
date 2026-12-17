/**
 * Verifies spec dimension label tokens (Inter/Noto 100 + stroke hairline, not body DM Sans).
 * Run: npx tsx scripts/spec-dim-label-smoke.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	SPEC_DIM_FONT_STACK,
	SPEC_DIM_FONT_WEIGHT,
	SPEC_DIM_STROKE_WIDTH,
} from "../src/react-app/components/canvas/SpecAnnotationOverlay";

assert.equal(SPEC_DIM_FONT_WEIGHT, 100);
assert.ok(SPEC_DIM_STROKE_WIDTH > 0 && SPEC_DIM_STROKE_WIDTH < 1);
assert.match(SPEC_DIM_FONT_STACK, /Inter/);
assert.doesNotMatch(SPEC_DIM_FONT_STACK, /--font-body/);

const overlayPath = join(
	dirname(fileURLToPath(import.meta.url)),
	"../src/react-app/components/canvas/SpecAnnotationOverlay.tsx",
);
const source = readFileSync(overlayPath, "utf8");
assert.match(source, /fontWeight=\{SPEC_DIM_FONT_WEIGHT\}/);
assert.match(source, /fontFamily=\{SPEC_DIM_FONT_STACK\}/);
assert.doesNotMatch(source, /fontWeight:\s*100/);
assert.doesNotMatch(source, /fontWeight:\s*500/);
assert.match(source, /fill="none"/);
assert.match(source, /stroke=\{SPEC_RED\}/);
/** 关尺寸时不得用 captions 旁路仍显示红色 mm 字 */
assert.doesNotMatch(source, /!useDimArrows/);
assert.doesNotMatch(source, /!showDimArrows/);
assert.doesNotMatch(source, /captions\.map/);
assert.match(source, /showDimLabels && foldBack/);

console.log("spec-dim-label-smoke: ok");