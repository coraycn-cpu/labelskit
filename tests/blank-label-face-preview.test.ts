import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	careSymbolIdsFromSampleIconIds,
	resolveBlankLabelFacePreview,
	resolveCareFacePreview,
} from "../src/shared/blank-label-face-preview.ts";
import {
	buildCompanyPresetContent,
	mergeItemContent,
	templateItemContent,
	washLabelCompositionProvided,
} from "../src/shared/item-content.ts";

// 与 item-content 中私有常量一致，用于断言回落文案
const TEMPLATE_COMPOSITION =
	"面料：棉 80% · 聚酯纤维 20%（模板示例）";

describe("空白标预览设计稿标面", () => {
	test("有 sampleReference 时洗水标预览画出确认成分、印字与可映射护理符号", () => {
		const sample = {
			assetKey: "sample.jpg",
			composition: "面料：100% 棉",
			printedText: "最高洗涤温度 40℃\n不可漂白",
			iconIds: [
				"care_wash_40",
				"care_no_bleach",
				"registered_mark",
				"care_unknown_symbol",
				"line_horizontal",
			],
		};
		const face = resolveBlankLabelFacePreview(
			"single_end_care_label",
			"CARE",
			{ sampleReference: sample },
		);
		assert.equal(face.composition, "面料：100% 棉");
		assert.equal(face.careTextZh, "最高洗涤温度 40℃\n不可漂白");
		assert.deepEqual(face.careSymbols, ["wash_40", "no_bleach"]);

		const preset = buildCompanyPresetContent(
			"single_end_care_label",
			"CARE",
			sample,
		);
		assert.equal(preset.composition, "面料：100% 棉");
		assert.equal(preset.careTextZh, sample.printedText);
		assert.deepEqual(preset.careSymbols, ["wash_40", "no_bleach"]);
	});

	test("无 sampleReference 时回落公司棉涤模板示例与默认护理", () => {
		const face = resolveCareFacePreview("CARE", undefined);
		assert.equal(face.composition, TEMPLATE_COMPOSITION);
		assert.ok(face.careTextZh?.includes("40℃"));
		assert.deepEqual(face.careSymbols, [
			"wash_40",
			"no_bleach",
			"tumble_low",
			"iron_medium",
			"dryclean_P",
		]);
	});

	test("对不上的图标与线条/注册商标不出现在 careSymbols", () => {
		assert.deepEqual(
			careSymbolIdsFromSampleIconIds([
				"registered_mark",
				"line_horizontal",
				"care_wash_30",
				"not_a_real_icon",
			]),
			["wash_30"],
		);
	});

	test("客户改成分只写设计 content，不回写模板 companyPreset", () => {
		const sample = {
			assetKey: "s.jpg",
			composition: "面料：100% 亚麻",
			printedText: "轻柔手洗",
			iconIds: ["care_hand_wash"],
		};
		const original = templateItemContent(
			"single_end_care_label",
			"CARE",
			["中文"],
			sample,
		);
		const presetComposition = original.companyPresetContent!.composition!;
		const patched = mergeItemContent(original, {
			composition: "客户自填：90% 棉",
			careCompositionEntered: true,
		});
		assert.equal(patched.companyPresetContent?.composition, presetComposition);
		assert.equal(patched.composition, "客户自填：90% 棉");
		assert.equal(washLabelCompositionProvided(patched), true);
		assert.equal(washLabelCompositionProvided(original), false);
	});

	test("主唛与码标预览展示品牌标识而非空白", () => {
		const main = resolveBlankLabelFacePreview(
			"single_end_main_label",
			"ARCHIVE",
			{},
			{ subtitle: "EST. 2020" },
		);
		assert.equal(main.logoText, "ARCHIVE");
		assert.equal(main.subtitle, "EST. 2020");

		const size = resolveBlankLabelFacePreview(
			"single_end_size_label",
			"M",
			{},
		);
		assert.equal(size.sizeLabel, "M");
	});
});