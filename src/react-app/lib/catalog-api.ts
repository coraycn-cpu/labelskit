import type {
	CatalogListResponse,
	CatalogMeta,
	StyleCard,
	SuiteCard,
} from "../../shared/catalog";

export type {
	CatalogListResponse,
	CatalogMeta,
	MaterialType,
	StyleCard,
	SuiteCard,
} from "../../shared/catalog";

export interface CatalogFilters {
	category?: string;
	style?: string | null;
	materialType?: string | null;
	garment?: string | null;
}

function buildQuery(filters: CatalogFilters): string {
	const params = new URLSearchParams();
	if (filters.category && filters.category !== "all") {
		params.set("category", filters.category);
	}
	if (filters.style) params.set("style", filters.style);
	if (filters.materialType) params.set("materialType", filters.materialType);
	if (filters.garment) params.set("garment", filters.garment);
	const qs = params.toString();
	return qs ? `?${qs}` : "";
}

async function getJson<T>(url: string): Promise<T> {
	const res = await fetch(url);
	if (!res.ok) {
		throw new Error(`catalog_request_failed:${res.status}`);
	}
	return res.json() as Promise<T>;
}

export function fetchCatalog(
	filters: CatalogFilters = {},
): Promise<CatalogListResponse> {
	return getJson(`/api/catalog${buildQuery(filters)}`);
}

export function fetchCatalogMeta(): Promise<CatalogMeta> {
	return getJson("/api/catalog/meta");
}

export function fetchStyle(
	idOrSlug: string,
): Promise<{ style: StyleCard; meta: CatalogMeta }> {
	return getJson(`/api/catalog/styles/${encodeURIComponent(idOrSlug)}`);
}

export function fetchSuite(
	idOrSlug: string,
): Promise<{ suite: SuiteCard; meta: CatalogMeta }> {
	return getJson(`/api/catalog/suites/${encodeURIComponent(idOrSlug)}`);
}

export function formatReferencePrice(cents: number): string {
	return `$${(cents / 100).toFixed(2)}/pc 起`;
}

export function formatMoq(moq: number): string {
	return `${moq} pcs 起`;
}
