/**
 * Verifies spec dimension label tokens (Inter 200, not body DM Sans / weight 100).
 * Run: npx tsx scripts/spec-dim-label-smoke.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	SPEC_DIM_FONT_STACK,
	SPEC_DIM_FONT_WEIGHT,
} from "../src/react-app/components/canvas/SpecAnnotationOverlay";

assert.equal(SPEC_DIM_FONT_WEIGHT, 200);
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
/** 关尺寸时不得用 captions 旁路仍显示红色 mm 字 */
assert.doesNotMatch(source, /!useDimArrows/);
assert.doesNotMatch(source, /!showDimArrows/);
assert.doesNotMatch(source, /captions\.map/);
assert.match(source, /showDimLabels && foldBack/);

console.log("spec-dim-label-smoke: ok");