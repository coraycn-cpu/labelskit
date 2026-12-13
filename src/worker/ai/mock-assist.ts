import type {
	AiAssistRequest,
	AiAssistResponse,
} from "../../shared/ai-assist";
import { CARE_SYMBOL_LABELS } from "../../shared/item-content";

export function runMockAiAssist(req: AiAssistRequest): AiAssistResponse {
	switch (req.action) {
		case "layout":
			return {
				action: "layout",
				intro: "建议收紧文字层级并留出安全区边距（仅内容排版）。",
				touchesProductionParams: false,
				contentProposal: {
					summary: "主品牌居中，成分与护理符号下移一级",
					contentPatch: {
						layoutHint: "compact",
						logoNote: "AI 排版：层级已优化",
					},
				},
			};
		case "translate":
			return {
				action: "translate",
				intro: "根据项目语言补充德文行（mock 翻译）。",
				touchesProductionParams: false,
				contentProposal: {
					summary: "英文保留，新增德文成分行",
					contentPatch: {
						languages: ["English", "Deutsch"],
						composition: `${req.content.composition}\n80% BAUMWOLLE · 20% POLYESTER`,
					},
				},
			};
		case "content_check":
			return {
				action: "content_check",
				intro: "内容结构化检查完成（mock）。",
				touchesProductionParams: false,
				checkInsight: {
					status:
						req.content.careSymbols.length < 2 ? "warn" : "ok",
					messages: [
						req.content.brandName
							? `品牌名：${req.content.brandName}`
							: "缺少品牌名",
						req.content.composition.includes("%")
							? "成分格式可读"
							: "建议补充百分比成分",
						`护理符号：${req.content.careSymbols
							.map((s) => CARE_SYMBOL_LABELS[s] ?? s)
							.join(" · ")}`,
					],
				},
			};
		case "sewing_suggestion":
			return {
				action: "sewing_suggestion",
				intro: "根据物料类型推荐车缝位（需确认后写入生产参数）。",
				touchesProductionParams: true,
				sewingProposal: {
					summary:
						req.params.materialType === "single_end_care_label"
							? "洗水标建议侧缝折入，上缘留 2mm 缝份区"
							: "主唛/码标建议后领中间上缘车缝",
					sewPlacement:
						req.params.materialType === "single_end_care_label"
							? "侧缝 · 折入侧缝（AI 建议）"
							: "后领中间 · 上缘车缝（AI 建议）",
					sewGuideOffsetMm:
						req.params.materialType === "single_end_care_label" ? 2 : 1.5,
				},
			};
	}
}