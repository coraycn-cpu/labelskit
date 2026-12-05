import type { CatalogMeta, StyleCard } from "../../shared/catalog";
import type { StyleDetailPayload } from "../../shared/design";

export interface StyleDetailResponse {
	style: StyleCard;
	detail: StyleDetailPayload;
	meta: CatalogMeta;
}

async function getJson<T>(url: string): Promise<T> {
	const res = await fetch(url);
	if (!res.ok) {
		throw new Error(`detail_request_failed:${res.status}`);
	}
	return res.json() as Promise<T>;
}

export function fetchStyleDetail(
	idOrSlug: string,
): Promise<StyleDetailResponse> {
	return getJson(
		`/api/catalog/styles/${encodeURIComponent(idOrSlug)}/detail`,
	);
}