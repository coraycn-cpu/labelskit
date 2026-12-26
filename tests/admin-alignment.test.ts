import { describe, expect, test } from "bun:test";
import {
	baseColorForStyleTone,
	CANVAS_BASE_COLOR_SWATCHES,
	defaultTextColorForBaseColor,
	STYLE_TONE_OPTIONS,
} from "../src/shared/canvas-color-swatches";
import { templateItemContent } from "../src/shared/item-content";
import { SUITE_ROLE_LABELS } from "../src/shared/suite-roles";
import { LABEL_KIND_LABELS } from "../src/shared/woven-taxonomy";
import { rowToSuiteCard } from "../src/worker/catalog/store";

describe("admin-frontend data alignment", () => {
	test("SUITE_ROLE_LABELS matches LABEL_KIND_LABELS", () => {
		expect(SUITE_ROLE_LABELS.main).toBe(LABEL_KIND_LABELS.main);
		expect(SUITE_ROLE_LABELS.size).toBe(LABEL_KIND_LABELS.size);
		expect(SUITE_ROLE_LABELS.care).toBe(LABEL_KIND_LABELS.care);
	});

	test("STYLE_TONE_OPTIONS maps tones consistently and sets readable text colors", () => {
		expect(baseColorForStyleTone("paper")).toBe("#f5f2eb");
		expect(baseColorForStyleTone("ink")).toBe("#1a1a1a");
		expect(baseColorForStyleTone("moss")).toBe("#536457");
		expect(defaultTextColorForBaseColor("#1a1a1a")).toBe("#FBFAF6");
		expect(defaultTextColorForBaseColor("#536457")).toBe("#FBFAF6");
		expect(defaultTextColorForBaseColor("#f5f2eb")).toBe("#252422");
		expect(STYLE_TONE_OPTIONS.length).toBe(5);
		expect(CANVAS_BASE_COLOR_SWATCHES.some((s) => s.value === "#1a1a1a")).toBe(true);
	});

	test("templateItemContent propagates dark preview tone and light text styles", () => {
		const inkContent = templateItemContent(
			"single_end_main_label",
			"NIGHT",
			["English"],
			undefined,
			"ink",
		);
		expect(inkContent.canvasVisual?.baseColor).toBe("#1a1a1a");
		expect(inkContent.companyPresetContent?.textStyles?.logoText?.color).toBe("#FBFAF6");

		const mossContent = templateItemContent(
			"double_end_main_label",
			"FOREST",
			["English"],
			undefined,
			"moss",
		);
		expect(mossContent.canvasVisual?.baseColor).toBe("#536457");
		expect(mossContent.companyPresetContent?.textStyles?.logoText?.color).toBe("#FBFAF6");

		const paperContent = templateItemContent(
			"double_end_main_label",
			"CLOUD",
			["English"],
			undefined,
			"paper",
		);
		expect(paperContent.canvasVisual?.baseColor).toBe("#f5f2eb");
		expect(paperContent.companyPresetContent?.textStyles?.logoText?.color).toBe("#252422");
	});

	test("rowToSuiteCard strips stale hangtag subtitle when materials omit hangtag", () => {
		const now = new Date();
		const card = rowToSuiteCard({
			id: "suite-cotton",
			slug: "cotton-suite",
			name: "棉麻自然风套装",
			styleTagsJson: '["natural"]',
			garmentTypesJson: '["tee"]',
			previewJson: JSON.stringify({
				brandMark: "LINEN",
				subtitle: "主唛 + 码标 + 洗水标 + 吊牌",
				tone: "linen",
			}),
			materialsJson: JSON.stringify([
				"double_end_main_label",
				"single_end_size_label",
				"single_end_care_label",
			]),
			moq: 100,
			referencePriceLabel: "套装参考",
			referencePriceCents: 68,
			status: "published",
			sortOrder: 0,
			createdAt: now,
			updatedAt: now,
		});
		expect(card.preview.subtitle).toBe("主唛 + 码标 + 洗水标");
	});
});
