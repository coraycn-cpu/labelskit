import { catalogMeta, styleSeed, suiteSeed } from "./seed";
import type {
	CatalogListResponse,
	GarmentType,
	MaterialType,
	StyleCard,
	StyleTag,
	SuiteCard,
} from "./types";

export interface CatalogQuery {
	category?: string | null;
	style?: string | null;
	materialType?: string | null;
	garment?: string | null;
}

function publishedStyles(): StyleCard[] {
	return styleSeed.filter((s) => s.status === "published");
}

function publishedSuites(): SuiteCard[] {
	return suiteSeed.filter((s) => s.status === "published");
}

function matchStyle(
	item: StyleCard,
	{ category, style, materialType, garment }: CatalogQuery,
): boolean {
	const cat = category ?? "all";

	if (cat === "suite") return false;

	if (cat !== "all") {
		const catMeta = catalogMeta.categories.find((c) => c.id === cat);
		if (catMeta?.materialType && item.materialType !== catMeta.materialType) {
			return false;
		}
	}

	if (materialType && item.materialType !== (materialType as MaterialType)) {
		return false;
	}

	if (style && !item.styleTags.includes(style as StyleTag)) {
		return false;
	}

	if (garment && !item.garmentTypes.includes(garment as GarmentType)) {
		return false;
	}

	return true;
}

function matchSuite(
	item: SuiteCard,
	{ category, style, materialType, garment }: CatalogQuery,
): boolean {
	const cat = category ?? "all";

	if (cat !== "all" && cat !== "suite") return false;

	if (
		materialType &&
		!item.materials.includes(materialType as MaterialType)
	) {
		return false;
	}

	if (style && !item.styleTags.includes(style as StyleTag)) {
		return false;
	}

	if (garment && !item.garmentTypes.includes(garment as GarmentType)) {
		return false;
	}

	return true;
}

export function listCatalog(query: CatalogQuery = {}): CatalogListResponse {
	const category = query.category ?? "all";
	const style = query.style || null;
	const materialType = query.materialType || null;
	const garment = query.garment || null;

	const filters = { category, style, materialType, garment };

	const styles = publishedStyles().filter((item) =>
		matchStyle(item, filters),
	);
	const suites = publishedSuites().filter((item) =>
		matchSuite(item, filters),
	);

	return {
		styles,
		suites,
		meta: catalogMeta,
		filters,
	};
}

export function getStyleByIdOrSlug(idOrSlug: string): StyleCard | undefined {
	return publishedStyles().find(
		(s) => s.id === idOrSlug || s.slug === idOrSlug,
	);
}

export function getSuiteByIdOrSlug(idOrSlug: string): SuiteCard | undefined {
	return publishedSuites().find(
		(s) => s.id === idOrSlug || s.slug === idOrSlug,
	);
}

export { catalogMeta };
