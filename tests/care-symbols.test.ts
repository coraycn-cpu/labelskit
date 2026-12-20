import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	CARE_SYMBOL_CATALOG,
	CARE_SYMBOL_IDS,
	careSymbolGroup,
	normalizeCareSymbolOrder,
} from "../src/shared/care-symbols.ts";
import {
	CANVAS_PRESET_ICON_CATALOG,
	presetIconsForLabelKind,
} from "../src/shared/canvas-preset-icons.ts";
import { defaultPresetIconRect } from "../src/shared/canvas-element-layout.ts";
import { GARMENT_FABRIC_PRESETS, matchGarmentFabricComposition } from "../src/shared/garment-fabric-presets.ts";
import { currentCareRecommendation, hasManualCare, planCareCompositionCommit } from "../src/shared/garment-fabric-apply.ts";
import { DEFAULT_ITEM_CONTENT, mergeItemContent, seedCustomerCanvasDefaults, templateItemContent, washLabelCompositionProvided } from "../src/shared/item-content.ts";
import { effectiveCareSymbols } from "../src/shared/item-definition.ts";

describe("护理符号目录", () => {
	test("目录 ID 唯一且每项都有对应的护理预设图标", () => {
		assert.equal(new Set(CARE_SYMBOL_IDS).size, CARE_SYMBOL_IDS.length);

		const presetIds = new Set(
			CANVAS_PRESET_ICON_CATALOG.map((preset) => preset.id),
		);
		for (const symbol of CARE_SYMBOL_CATALOG) {
			assert.notEqual(symbol.label.trim(), "");
			assert.equal(presetIds.has(`care_${symbol.id}`), true);
		}
	});

	test("主唛和码标隐藏护理符号，洗标显示完整目录", () => {
		for (const kind of ["main", "size"] as const) {
			assert.equal(
				presetIconsForLabelKind(kind).some(
					(preset) => preset.category === "care",
				),
				false,
			);
		}
		assert.equal(
			presetIconsForLabelKind("care").filter(
				(preset) => preset.category === "care",
			).length,
			CARE_SYMBOL_CATALOG.length,
		);
	});

	test("护理预设仅引用有效符号且每个护理步骤不重复", () => {
		const known = new Set(CARE_SYMBOL_IDS);
		for (const preset of GARMENT_FABRIC_PRESETS) {
			const groups = preset.careSymbols.map(careSymbolGroup);
			assert.equal(preset.careSymbols.every((id) => known.has(id)), true);
			assert.equal(new Set(groups).size, groups.length);
		}
	});

	test("独立护理图标默认使用 5mm 可打印方框", () => {
		const rect = defaultPresetIconRect(30, 40, 0, 1, "care_wash_30");
		assert.equal(rect.widthMm, 5);
		assert.equal(rect.heightMm, 5);
	});

	test("自定义符号恢复标准步骤顺序并去重", () => {
		assert.deepEqual(
			normalizeCareSymbolOrder([
				"iron_high",
				"wash_60",
				"no_bleach",
				"wash_60",
			]),
			["wash_60", "no_bleach", "iron_high"],
		);
	});

	test("只识别五条完整配方，且符号、护理正文仍来自同一预设", () => {
		for (const preset of GARMENT_FABRIC_PRESETS) {
			assert.equal(matchGarmentFabricComposition(preset.composition), preset);
			const { recommendation } = planCareCompositionCommit(DEFAULT_ITEM_CONTENT, preset.composition);
			assert.ok(recommendation);
			assert.equal(recommendation.confirm, false);
			assert.equal(recommendation.patch.careTextZh, preset.careTextZh);
			assert.deepEqual(recommendation.patch.careSymbols, preset.careSymbols);
		}
		assert.equal(matchGarmentFabricComposition("ＦＡＢＲＩＣ：20％ POLYESTER、COTTON 80％")?.id, "cotton_poly_80_20");
		assert.equal(matchGarmentFabricComposition("纤维成分: 涤纶 30%; 70% 羊毛")?.id, "wool_blend");
		for (const value of [
			"纯棉", "100%棉麻", "100% recycled polyester", "100% 涤纶（特殊涂层）",
			"棉90% / 涤纶10%", "棉80% / 羊毛20%", "棉80% / 聚酯纤维20% / 氨纶1%",
			"面料：100% 棉；里料：100% 聚酯纤维", "100% cotton, 20% cotton", "80% COTTON · 20% POLY",
		]) assert.equal(matchGarmentFabricComposition(value), undefined, value);
	});

	test("只提交成分时不改写护理或布局；覆盖手改与恢复删除的护理槽需确认", () => {
		const template = seedCustomerCanvasDefaults(
			templateItemContent("single_end_care_label", "CARE", []), "single_end_care_label", "", [],
		);
		assert.equal(hasManualCare(template), false);
		const { recommendation } = planCareCompositionCommit(template, "100%棉");
		assert.ok(recommendation);
		const applied = mergeItemContent(template, recommendation.patch);
		assert.equal(currentCareRecommendation(applied)?.automatic, true);
		const content = {
			...applied, careTextZh: "工厂指定冷水洗", careSymbols: [],
			dismissedCanvasElementKeys: ["careSymbols", "sizeLabel"],
			canvasElements: { composition: { xMm: 2, yMm: 3, widthMm: 10, heightMm: 5, zIndex: 2 } },
		};
		const proposed = planCareCompositionCommit(content, " 100% Linen ");
		assert.ok(proposed.recommendation);
		assert.equal(proposed.recommendation.confirm, true);
		const declined = mergeItemContent(content, proposed.compositionOnly);
		assert.equal(declined.composition, "100% Linen");
		assert.equal(declined.careTextZh, "工厂指定冷水洗");
		assert.deepEqual(declined.careSymbols, []);
		assert.deepEqual(declined.dismissedCanvasElementKeys, ["careSymbols", "sizeLabel"]);
		assert.equal(currentCareRecommendation(declined), undefined);
		const accepted = mergeItemContent(content, proposed.recommendation.patch);
		assert.deepEqual(accepted.canvasElements, content.canvasElements);
		assert.deepEqual(accepted.dismissedCanvasElementKeys, ["sizeLabel"]);
		assert.equal(planCareCompositionCommit(content, "特殊工艺棉").recommendation, undefined);
	});

	test("公司预设护理符号为空时，建项 seed 后不补默认三符号", () => {
		const sample = {
			assetKey: "x",
			composition: "特殊工艺棉 90%",
			printedText: "注意洗涤方式请咨询厂商",
			iconIds: ["registered_mark"],
		};
		const fromTemplate = templateItemContent(
			"single_end_care_label",
			"CARE",
			[],
			sample,
		);
		assert.deepEqual(fromTemplate.companyPresetContent?.careSymbols, []);
		const seeded = seedCustomerCanvasDefaults(
			fromTemplate,
			"single_end_care_label",
			"",
			[],
		);
		assert.deepEqual(seeded.careSymbols, []);
		assert.deepEqual(effectiveCareSymbols(seeded), []);
	});

	test("历史有效成分无需重填，模板/识别示例、纯空格和删除不满足必填", () => {
		const original = templateItemContent("single_end_care_label", "CARE", []);
		const seeded = seedCustomerCanvasDefaults(original, "single_end_care_label", "", []);
		assert.equal(seeded.composition, "");
		assert.equal(washLabelCompositionProvided(original), false);
		assert.equal(washLabelCompositionProvided(DEFAULT_ITEM_CONTENT), false);
		for (const composition of [" \t　 ", original.companyPresetContent!.composition!, "80% COTTON · 20% POLY（识别 mock）"]) {
			assert.equal(washLabelCompositionProvided({ ...original, composition }), false);
		}
		const historical = { ...original, composition: "50% 棉；50% 天丝" };
		assert.equal(washLabelCompositionProvided(historical), true);
		assert.equal(washLabelCompositionProvided({ ...historical, dismissedCanvasElementKeys: ["composition"] }), false);
		assert.equal(washLabelCompositionProvided({ ...DEFAULT_ITEM_CONTENT, careCompositionEntered: true }), true);
	});
});
