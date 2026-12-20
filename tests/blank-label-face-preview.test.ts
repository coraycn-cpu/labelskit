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
import { extractCareTextZhFromPrintedText } from "../src/shared/sample-care-text.ts";
import { GARMENT_FABRIC_PRESETS } from "../src/shared/garment-fabric-presets.ts";

const TEMPLATE_COMPOSITION =
	"面料：棉 80% · 聚酯纤维 20%（模板示例）";

describe("空白标预览设计稿标面", () => {
	test("从可见印字拆洗涤说明，成分行与尺码不进 careTextZh", () => {
		const printed = [
			"面料：棉 80% · 聚酯纤维 20%",
			"M / L",
			"最高洗涤温度 40℃",
			"不可漂白",
			"安全类别：B类",
		].join("\n");
		const extracted = extractCareTextZhFromPrintedText(
			printed,
			"面料：棉 80% · 聚酯纤维 20%",
		);
		assert.equal(extracted, "最高洗涤温度 40℃\n不可漂白");
		const face = resolveCareFacePreview("CARE", {
			assetKey: "x",
			composition: "面料：棉 80% · 聚酯纤维 20%",
			printedText: printed,
		});
		assert.equal(face.careTextZh, extracted);
		assert.equal(face.logoText, "");
	});

	test("印字拆不出护理句时，仅用已确认成分匹配到的预设说明", () => {
		const cottonPreset = GARMENT_FABRIC_PRESETS.find((p) => p.id === "cotton_100")!;
		const face = resolveCareFacePreview("CARE", {
			assetKey: "x",
			composition: cottonPreset.composition,
			printedText: "SAMPLE TEXT ONLY\nGB/T 18401",
		});
		assert.equal(face.composition, cottonPreset.composition);
		assert.equal(face.careTextZh, cottonPreset.careTextZh);
		assert.deepEqual(face.careSymbols, cottonPreset.careSymbols);
	});

	test("已确认成分匹配不到预设时不冒充棉涤说明与符号", () => {
		const face = resolveCareFacePreview("CARE", {
			assetKey: "x",
			composition: "特殊工艺棉 90% · 未知纤维 10%",
			printedText: "仅成分无护理句",
			iconIds: ["registered_mark"],
		});
		assert.equal(face.composition, "特殊工艺棉 90% · 未知纤维 10%");
		assert.equal(face.careTextZh, "");
		assert.deepEqual(face.careSymbols, []);
	});

	test("有 sampleReference 时画出可映射护理符号，过滤注册商标", () => {
		const sample = {
			assetKey: "sample.jpg",
			composition: "面料：100% 棉",
			printedText: "最高洗涤温度 40℃\n不可漂白",
			iconIds: [
				"care_wash_40",
				"care_no_bleach",
				"registered_mark",
				"line_horizontal",
			],
		};
		const face = resolveBlankLabelFacePreview(
			"single_end_care_label",
			"CARE",
			{ sampleReference: sample },
		);
		assert.equal(face.logoText, "");
		assert.equal(face.composition, "面料：100% 棉");
		assert.equal(face.careTextZh, "最高洗涤温度 40℃\n不可漂白");
		assert.deepEqual(face.careSymbols, ["wash_40", "no_bleach"]);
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
			printedText: "仅可手洗",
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

	test("洗水标预览不展示样式 brandMark 与 subtitle", () => {
		const face = resolveBlankLabelFacePreview(
			"single_end_care_label",
			"STYLE MARK",
			{},
			{ subtitle: "COMPOSITION" },
		);
		assert.equal(face.logoText, "");
		assert.equal(face.subtitle, undefined);
	});

	test("有样片印字或图标但无确认成分时，不画棉涤模板成分", () => {
		const iconsOnly = resolveCareFacePreview("CARE", {
			assetKey: "x",
			iconIds: ["care_wash_30"],
		});
		assert.equal(iconsOnly.composition, "");
		assert.deepEqual(iconsOnly.careSymbols, ["wash_30"]);

		const printOnly = resolveCareFacePreview("CARE", {
			assetKey: "x",
			printedText: "不可漂白",
		});
		assert.equal(printOnly.composition, "");
		assert.equal(printOnly.careTextZh, "不可漂白");
	});

	test("泛泛的「洗」字不构成洗涤说明", () => {
		assert.equal(
			extractCareTextZhFromPrintedText("注意洗涤方式请咨询厂商"),
			undefined,
		);
	});

	test("主唛与码标预览展示品牌标识而非空白", () => {
		const main = resolveBlankLabelFacePreview(
			"single_end_main_label",
			"ARCHIVE",
			{},
			{ subtitle: "EST. 2020" },
		);
		assert.equal(main.logoText, "ARCHIVE");

		const preset = buildCompanyPresetContent(
			"single_end_care_label",
			"CARE",
			{
				assetKey: "s.jpg",
				composition: "面料：100% 棉",
				printedText: "不可漂白",
				iconIds: ["care_no_bleach"],
			},
		);
		assert.equal(preset.careTextZh, "不可漂白");
		assert.deepEqual(preset.careSymbols, ["no_bleach"]);
	});
});