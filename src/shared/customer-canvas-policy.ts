import type { MaterialType } from "./catalog";
import {
	isCareLabelType,
	isMainLabelType,
	isSizeLabelType,
} from "./catalog";

/** 画板就地可编辑的内容区（前台收紧策略） */
export interface CanvasContentPolicy {
	logoImage: boolean;
	logoText: boolean;
	brandName: boolean;
	sizeLabel: boolean;
	composition: boolean;
	/** 洗标中文护理说明（多行） */
	careTextZh: boolean;
	careSymbols: boolean;
}

export function canvasContentPolicy(materialType: MaterialType): CanvasContentPolicy {
	if (isCareLabelType(materialType)) {
		return {
			logoImage: false,
			logoText: false,
			brandName: false,
			sizeLabel: true,
			composition: true,
			careTextZh: true,
			careSymbols: true,
		};
	}
	if (isSizeLabelType(materialType)) {
		return {
			logoImage: false,
			logoText: false,
			brandName: false,
			sizeLabel: true,
			composition: false,
			careTextZh: false,
			careSymbols: false,
		};
	}
	if (isMainLabelType(materialType)) {
		return {
			logoImage: true,
			logoText: true,
			brandName: false,
			sizeLabel: false,
			composition: false,
			careTextZh: false,
			careSymbols: false,
		};
	}
	return {
		logoImage: true,
		logoText: true,
		brandName: false,
		sizeLabel: false,
		composition: false,
		careTextZh: false,
		careSymbols: false,
	};
}

/** 画板右侧生产参数：客户仅确认数量与交期 */
export const CUSTOMER_FORM_PARAM_KEYS = new Set([
	"quantity",
	"leadTimeDaysMin",
	"leadTimeDaysMax",
]);