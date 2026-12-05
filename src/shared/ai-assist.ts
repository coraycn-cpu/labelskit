import type { ItemContent } from "./item-content";
import type { DesignItemParams } from "./design";

export type AiAssistAction =
	| "layout"
	| "translate"
	| "content_check"
	| "sewing_suggestion";

export interface AiAssistRequest {
	action: AiAssistAction;
	projectId: string;
	itemId: string;
	content: ItemContent;
	params: DesignItemParams;
	projectBrandName: string;
}

export interface AiContentProposal {
	contentPatch: Partial<ItemContent>;
	summary: string;
}

export interface AiSewingProposal {
	/** Preview only until user confirms — touches production params */
	sewPlacement: string;
	sewGuideOffsetMm: number;
	summary: string;
}

export interface AiCheckInsight {
	messages: string[];
	status: "ok" | "warn" | "risk";
}

export interface AiAssistResponse {
	action: AiAssistAction;
	intro: string;
	touchesProductionParams: boolean;
	contentProposal?: AiContentProposal;
	sewingProposal?: AiSewingProposal;
	checkInsight?: AiCheckInsight;
}

/** Client-side undo snapshot before confirm */
export interface AiUndoSnapshot {
	itemId: string;
	content: ItemContent;
	params?: Pick<
		DesignItemParams,
		"sewPlacement" | "sewGuideOffsetMm"
	>;
}