import type {
	CreateRetailOrderBody,
	RetailGoodRecord,
	RetailGoodsListResponse,
	RetailOrderRecord,
} from "../../shared/retail-goods";
import { paramImageFileUrl } from "../../shared/param-images";

async function parseJson<T>(res: Response): Promise<T> {
	const body = (await res.json().catch(() => ({}))) as T & { error?: string };
	if (!res.ok) {
		throw new Error(
			(body as { error?: string }).error ?? `request_failed:${res.status}`,
		);
	}
	return body;
}

export function fetchRetailGoods(): Promise<RetailGoodsListResponse> {
	return fetch("/api/retail/goods").then((r) => parseJson(r));
}

export function fetchRetailGood(
	idOrSlug: string,
): Promise<{ good: RetailGoodRecord }> {
	return fetch(`/api/retail/goods/${encodeURIComponent(idOrSlug)}`).then((r) =>
		parseJson(r),
	);
}

export function createRetailOrder(
	body: CreateRetailOrderBody,
): Promise<{ order: RetailOrderRecord }> {
	return fetch("/api/retail/orders", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	}).then((r) => parseJson(r));
}

export function retailImageUrl(assetKey: string | null | undefined): string | null {
	const trimmed = assetKey?.trim();
	if (!trimmed) return null;
	if (trimmed.startsWith("/") || /^https?:\/\//i.test(trimmed)) return trimmed;
	return paramImageFileUrl(trimmed);
}

const ERROR_LABELS: Record<string, string> = {
	below_moq: "数量低于起订量",
	goods_not_found: "商品不存在或已下架",
	goods_not_available: "商品不可售",
	invalid_body: "请填写完整下单信息",
	contact_required: "请填写联系人与联系方式",
};

export function explainRetailError(code: string): string {
	return ERROR_LABELS[code] ?? code;
}