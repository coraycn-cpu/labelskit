/**
 * 文字排版共享模块冒烟（无 dev server）。
 * Run: bun run scripts/text-styles-smoke.ts
 */
import assert from "node:assert/strict";
import {
	DEFAULT_ITEM_CONTENT,
	mergeItemContent,
	templateItemContent,
} from "../src/shared/item-content";
import {
	LABEL_FONT_CATALOG,
	mergeTextStylesMap,
	resolveTextStyle,
	textStyleToCss,
} from "../src/shared/text-styles";
import { buildDesignExportPackage } from "../src/shared/work-order";
import type { DesignItemRecord, DesignProjectRecord } from "../src/shared/design";
import { DEFAULT_PARAM_CONFIRMATIONS } from "../src/shared/param-confirm";
import type { ProjectQuote } from "../src/shared/quote";

assert.ok(LABEL_FONT_CATALOG.length >= 8, "font catalog MVP size");

const base = { ...DEFAULT_ITEM_CONTENT };
const withStyle = mergeItemContent(base, {
	textStyles: {
		brandName: {
			fontFamily: "yahei",
			fontSizeMm: 2.5,
			bold: true,
			color: "#A24F3F",
		},
	},
});
assert.equal(withStyle.textStyles?.brandName?.fontFamily, "yahei");
assert.equal(withStyle.textStyles?.brandName?.bold, true);

const mergedField = mergeItemContent(withStyle, {
	textStyles: {
		brandName: { fontSizeMm: 3.0 },
	},
});
assert.equal(mergedField.textStyles?.brandName?.fontFamily, "yahei");
assert.equal(mergedField.textStyles?.brandName?.fontSizeMm, 3.0);
assert.equal(mergedField.textStyles?.brandName?.bold, true);

const preset = templateItemContent("double_end_main_label", "ACME", ["English"]);
assert.ok(preset.companyPresetContent?.brandName);
const tryOverwritePreset = mergeItemContent(preset, {
	companyPresetContent: { brandName: "HACK" },
	textStyles: { brandName: { color: "#252422" } },
});
assert.equal(
	tryOverwritePreset.companyPresetContent?.brandName,
	preset.companyPresetContent?.brandName,
	"客户 PATCH 不得覆盖 companyPresetContent",
);
assert.equal(tryOverwritePreset.textStyles?.brandName?.color, "#252422");

const companyStyled = {
	...preset,
	companyPresetContent: {
		...preset.companyPresetContent,
		textStyles: {
			brandName: { fontFamily: "impact", bold: true },
		},
	},
};
const customerPartial = mergeItemContent(companyStyled, {
	textStyles: { brandName: { color: "#536457" } },
});
const resolved = resolveTextStyle(
	customerPartial.textStyles,
	customerPartial.companyPresetContent?.textStyles,
	"brandName",
);
assert.equal(resolved.fontFamily, "impact");
assert.equal(resolved.bold, true);
assert.equal(resolved.color, "#536457");

const css = textStyleToCss(resolved, 5);
assert.ok(css.fontSize > 0);
assert.equal(css.fontWeight, 700);

const cleared = mergeTextStylesMap(customerPartial.textStyles, {
	brandName: null,
});
assert.equal(cleared.brandName, undefined);

const item: DesignItemRecord = {
	id: "item-1",
	projectId: "p1",
	templateId: null,
	source: "template",
	materialType: "double_end_main_label",
	name: "主唛",
	params: {
		materialType: "double_end_main_label",
		templateId: "t1",
		templateSlug: "main",
		templateName: "Main",
		material: "涤纶织唛",
		finishedWidthMm: 15,
		finishedHeightMm: 50,
		expandedWidthMm: 15,
		expandedHeightMm: 60,
		foldMethod: "中折",
		process: "提花织",
		sewPlacement: "后领中",
		sewEdge: "上缘",
		seamAllowanceMm: 3,
		quantity: 500,
		leadTimeDaysMin: 10,
		leadTimeDaysMax: 15,
		moq: 300,
		referencePriceCents: 20,
		referencePriceNote: "ref",
		paramConfirmations: { ...DEFAULT_PARAM_CONFIRMATIONS },
	},
	content: customerPartial,
	status: "draft",
	sortOrder: 0,
};

const project: DesignProjectRecord = {
	id: "p1",
	name: "Typography smoke",
	status: "draft",
	context: {
		brandName: "ACME",
		styleCode: "T1",
		garmentTypes: ["tee"],
		targetLanguages: ["en"],
		salesMarket: "US",
		sourceStyleId: "s1",
		sourceStyleName: "Style",
		sourceStyleSlug: "style",
	},
	createdAt: new Date().toISOString(),
};

const quote: ProjectQuote = {
	status: "partial_pending",
	statusLabel: "待补",
	canLock: false,
	generatedAt: new Date().toISOString(),
	itemLines: [],
	fees: {
		bundleDiscountCents: 0,
		bundleDiscountPercent: 0,
		packagingCents: 0,
		combinedShippingCents: 0,
		rushFeeCents: 0,
	},
	itemsSubtotalCents: 0,
	projectTotalCents: 0,
	currency: "USD",
};

const exported = buildDesignExportPackage(project, [item], quote);
assert.equal(exported.items[0]?.content.textStyles?.brandName?.color, "#536457");
assert.ok(
	JSON.stringify(exported).includes('"textStyles"'),
	"export JSON 含 textStyles",
);
assert.ok(
	exported.workOrders.materials[0]?.contentSummary.some((l) =>
		l.includes("文字样式"),
	),
);

console.log("text-styles-smoke: ok");
