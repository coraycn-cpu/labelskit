import assert from "node:assert/strict";
import { test } from "node:test";
import { itemCareIssues, listCareIssues, newCareIssues } from "../src/shared/care-validation.ts";
import { GARMENT_FABRIC_PRESETS } from "../src/shared/garment-fabric-presets.ts";
import { DEFAULT_ITEM_CONTENT, type ItemContent } from "../src/shared/item-content.ts";

function label(careSymbols: string[], isolated: string[] = [], careTextZh = ""): ItemContent {
	return {
		...DEFAULT_ITEM_CONTENT,
		careSymbols,
		careTextZh,
		presetIconSlotIds: isolated.map((_, i) => `slot${i}`),
		presetIconBySlot: Object.fromEntries(isolated.map((id, i) => [`slot${i}`, `care_${id}`])),
	};
}

test("护理规则按操作校验，不把滚筒、自然晾晒和辅助警示混为一组", () => {
	for (const values of [
		["no_tumble", "line_dry", "dry_in_shade", "no_wring"],
		["tumble_low", "lay_flat", "dry_in_shade"],
		["line_dry", "drip_dry", "dry_in_shade"],
	]) assert.deepEqual(listCareIssues(label(values)), []);
	for (const [a, b] of [
		["wash_30", "wash_40"], ["wash_30", "no_wash"], ["wash_30", "hand_wash"],
		["bleach_any", "no_bleach"], ["bleach_any", "bleach_non_chlorine"],
		["tumble_low", "no_tumble"], ["iron_low", "iron_high"], ["iron_low", "no_iron"],
		["dryclean_P", "no_dryclean"], ["dryclean_P", "dryclean_F"], ["line_dry", "lay_flat"],
	]) {
		assert.equal(listCareIssues(label([a], [b]))[0]?.code, "conflict", `${a} / ${b}`);
	}
});

test("同一符号在组内、跨组与独立层、重复独立层均报告；已隐藏图层不参与", () => {
	for (const content of [
		label(["wash_30", "wash_30"]), label(["wash_30"], ["wash_30"]), label([], ["wash_30", "wash_30"]),
	]) assert.equal(listCareIssues(content)[0]?.code, "duplicate");
	const archived = label(["wash_30"], ["wash_30", "wash_30"]);
	assert.equal(newCareIssues(archived, label(["wash_30"], ["wash_30", "wash_30", "wash_30"]))[0]?.code, "duplicate");
	assert.deepEqual(listCareIssues({ ...archived, dismissedCanvasElementKeys: ["careSymbols", "presetIcon:slot1"] }), []);
	assert.deepEqual(itemCareIssues({ materialType: "single_end_size_label", content: archived }), []);
});

test("只识别明确护理短句；同义重复和矛盾报告，但说明与图标相互印证不算重复", () => {
	for (const preset of GARMENT_FABRIC_PRESETS) {
		assert.deepEqual(listCareIssues(label(preset.careSymbols, [], preset.careTextZh)), [], preset.id);
	}
	const issue = listCareIssues(label(["wash_30"], ["no_iron"], "最高洗涤温度 40℃；可中温熨烫"));
	assert.equal(issue.length, 2);
	assert.ok(issue.every(({ code }) => code === "conflict"));
	assert.equal(listCareIssues(label([], [], "不可漂白；禁止漂白"))[0]?.code, "duplicate");
	assert.equal(listCareIssues(label([], [], "不可熨烫，低温熨烫"))[0]?.code, "conflict");
	assert.equal(listCareIssues(label([], [], "先将衣物翻面后清洗；先将衣物翻面后清洗"))[0]?.code, "duplicate");
	assert.deepEqual(listCareIssues(label(["no_tumble", "line_dry", "dryclean_P"], [],
		"不可滚筒烘干；悬挂晾干；可干洗；若有涂层，请勿漂白；建议手洗或干洗")), []);
});
