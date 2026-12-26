import { userFacingApiError } from "../../shared/api-errors";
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
	labelKind?: string | null;
	foldMethod?: string | null;
	fixMethod?: string | null;
	installPlacement?: string | null;
	materialId?: string | null;
	garment?: string | null;
}

function buildQuery(filters: CatalogFilters): string {
	const params = new URLSearchParams();
	if (filters.category && filters.category !== "all") {
		params.set("category", filters.category);
	}
	if (filters.style) params.set("style", filters.style);
	if (filters.materialType) params.set("materialType", filters.materialType);
	if (filters.labelKind) params.set("labelKind", filters.labelKind);
	if (filters.foldMethod) params.set("foldMethod", filters.foldMethod);
	if (filters.fixMethod) params.set("fixMethod", filters.fixMethod);
	if (filters.installPlacement) {
		params.set("installPlacement", filters.installPlacement);
	}
	if (filters.materialId) params.set("materialId", filters.materialId);
	if (filters.garment) params.set("garment", filters.garment);
	const qs = params.toString();
	return qs ? `?${qs}` : "";
}

async function getJson<T>(url: string): Promise<T> {
	const res = await fetch(url);
	if (!res.ok) {
		const raw = await res.text();
		throw new Error(
			`catalog_request_failed:${res.status}:${raw}`,
		);
	}
	return res.json() as Promise<T>;
}

export function explainCatalogError(message: string): string {
	if (!message.startsWith("catalog_request_failed:")) return message;
	const rest = message.slice("catalog_request_failed:".length);
	const status = Number(rest.split(":")[0]) || 0;
	const raw = rest.includes(":") ? rest.slice(rest.indexOf(":") + 1) : "";
	return userFacingApiError(status, raw);
}

export function fetchCatalog(
	filters: CatalogFilters = {},
): Promise<CatalogListResponse> {
	return getJson(`/api/catalog${buildQuery(filters)}`);
}

export function fetchCatalogMeta(): Promise<CatalogMeta> {
	return getJson("/api/catalog/meta");
}

export function fetchCatalogMaterials(): Promise<
	import("../../shared/materials").MaterialsListResponse
> {
	return getJson("/api/catalog/materials");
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

export function fetchSuiteDetail(
	idOrSlug: string,
): Promise<{
	suite: SuiteCard;
	members: StyleCard[];
	meta: CatalogMeta;
}> {
	return getJson(
		`/api/catalog/suites/${encodeURIComponent(idOrSlug)}/detail`,
	);
}

export function formatReferencePrice(cents: number): string {
	return `$${(cents / 100).toFixed(2)}/pc 起`;
}

export function formatUsdCents(cents: number): string {
	return `$${(cents / 100).toFixed(2)}`;
}

export function formatMoq(moq: number): string {
	return `${moq} pcs 起`;
}
