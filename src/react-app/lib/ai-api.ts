import type { AiAssistRequest, AiAssistResponse } from "../../shared/ai-assist";

export function requestAiAssist(
	body: AiAssistRequest,
): Promise<AiAssistResponse> {
	return fetch("/api/ai/assist", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	}).then(async (res) => {
		if (!res.ok) {
			throw new Error(`ai_request_failed:${res.status}`);
		}
		return res.json() as Promise<AiAssistResponse>;
	});
}