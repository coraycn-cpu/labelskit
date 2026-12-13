/**
 * Phase 6 shared-module smoke (no dev server).
 * Run: bun run scripts/phase6-smoke.ts
 */
import assert from "node:assert/strict";
import type { DesignItemParams } from "../src/shared/design";
import { DEFAULT_PARAM_CONFIRMATIONS } from "../src/shared/param-confirm";
import { computeItemProductionCheck } from "../src/shared/production-check";
import {
	buildProjectQuotePayload,
	computeProjectQuote,
	formatUsd,
} from "../src/shared/quote";
import { buildWorkOrderBundle } from "../src/shared/work-order";

const baseParams: DesignItemParams = {
	materialType: "single_end_care_label",
	templateId: "t1",
	templateSlug: "care",
	templateName: "Test",
	material: "涤棉带",
	finishedWidthMm: 40,
	finishedHeightMm: 60,
	expandedWidthMm: 40,
	expandedHeightMm: 120,
	foldMethod: "中折",
	process: "数码印",
	sewPlacement: "后领中",
	sewEdge: "上缘",
	seamAllowanceMm: 3,
	quantity: 1000,
	leadTimeDaysMin: 12,
	leadTimeDaysMax: 18,
	moq: 500,
	referencePriceCents: 18,
	referencePriceNote: "ref",
	paramConfirmations: { ...DEFAULT_PARAM_CONFIRMATIONS },
};

const item = {
	id: "item-1",
	projectId: "p1",
	templateId: null,
	source: "template",
	materialType: "single_end_care_label" as const,
	name: "洗水标",
	params: baseParams,
	content: {
		logoText: "Demo",
		logoNote: "",
		brandName: "Demo",
		composition: "100%棉",
		sizeLabel: "M/L",
		languages: ["zh"],
		careSymbols: ["wash_30"],
		layoutHint: "stacked",
	},
	status: "draft",
	sortOrder: 0,
};

const project = {
	id: "p1",
	name: "Demo",
	status: "draft",
	context: {
		brandName: "Demo",
		styleCode: "D1",
		garmentTypes: ["tee"],
		targetLanguages: ["zh"],
		salesMarket: "US",
		sourceStyleId: "s1",
		sourceStyleName: "Style",
		sourceStyleSlug: "style",
	},
	createdAt: new Date().toISOString(),
};

const partial = buildProjectQuotePayload([item]);
assert.equal(partial.quote.status, "partial_pending");

item.params.paramConfirmations = {
	material: true,
	dimensions: true,
	process: true,
	sewPlacement: true,
};
const ready = buildProjectQuotePayload([item]);
assert.equal(ready.quote.status, "confirmed");
assert.ok(ready.quote.projectTotalCents > 0);

item.params.quantity = 400;
const refreshed = computeProjectQuote([item]);
assert.ok(refreshed.projectTotalCents !== ready.quote.projectTotalCents);

const wo = buildWorkOrderBundle(project, [item], ready.quote, ready.checks);
assert.equal(wo.materials.length, 1);
assert.ok(wo.materials[0].productionGuides.includeOnWorkOrder);

const risk = computeItemProductionCheck({
	...baseParams,
	quantity: 10,
	sewGuideOffsetMm: 5,
	materialType: "single_end_care_label",
});
assert.equal(risk.status, "risk");

console.log("phase6-smoke ok", {
	total: formatUsd(ready.quote.projectTotalCents),
	discount: ready.quote.fees.bundleDiscountPercent,
});