import type { DesignItemParams } from "./design";

/** PDR §15.2：材质/工艺/车缝位/尺寸须确认后才可视为最终价 */
export interface ItemParamConfirmations {
	material: boolean;
	dimensions: boolean;
	process: boolean;
	sewPlacement: boolean;
}

export const DEFAULT_PARAM_CONFIRMATIONS: ItemParamConfirmations = {
	material: false,
	dimensions: false,
	process: false,
	sewPlacement: false,
};

export function withParamConfirmations(
	params: DesignItemParams,
): DesignItemParams & { paramConfirmations: ItemParamConfirmations } {
	return {
		...params,
		paramConfirmations:
			params.paramConfirmations ?? { ...DEFAULT_PARAM_CONFIRMATIONS },
	};
}

export function missingConfirmations(
	params: DesignItemParams,
): (keyof ItemParamConfirmations)[] {
	const c = withParamConfirmations(params).paramConfirmations;
	return (
		Object.entries(c) as [keyof ItemParamConfirmations, boolean][]
	)
		.filter(([, ok]) => !ok)
		.map(([k]) => k);
}

export const CONFIRMATION_LABELS: Record<keyof ItemParamConfirmations, string> =
	{
		material: "材质",
		dimensions: "成品尺寸",
		process: "工艺",
		sewPlacement: "车缝位",
	};