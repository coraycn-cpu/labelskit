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
import { GARMENT_FABRIC_PRESETS } from "../src/shared/garment-fabric-presets.ts";
import { contentHasManualCareBeforePreset } from "../src/shared/garment-fabric-apply.ts";
import { DEFAULT_ITEM_CONTENT } from "../src/shared/item-content.ts";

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

	test("首次应用不把系统默认内容误判为客户手改", () => {
		assert.equal(
			contentHasManualCareBeforePreset({ ...DEFAULT_ITEM_CONTENT }),
			false,
		);
		assert.equal(
			contentHasManualCareBeforePreset({
				...DEFAULT_ITEM_CONTENT,
				composition: "客户手改成分",
			}),
			true,
		);
	});
});
