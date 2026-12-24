import { migrateLegacyMaterialType } from "../../shared/catalog";
import type { LabelKind } from "../../shared/woven-taxonomy";
import { catalogMeta } from "./seed";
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
	/** @deprecated 使用 labelKind；仍接受旧四类 id */
	materialType?: string | null;
	labelKind?: string | null;
	foldMethod?: string | null;
	fixMethod?: string | null;
	installPlacement?: string | null;
	materialId?: string | null;
	garment?: string | null;
}

function materialTypeToLabelKind(mt: MaterialType): LabelKind {
	if (mt === "single_end_size_label") return "size";
	if (mt === "single_end_care_label") return "care";
	return "main";
}

function resolveLabelKindFilter(
	query: CatalogQuery,
): LabelKind | MaterialType | null {
	if (query.labelKind) return query.labelKind as LabelKind;
	if (query.materialType) {
		const fromLegacy = query.materialType;
		if (
			fromLegacy === "main" ||
			fromLegacy === "size" ||
			fromLegacy === "care"
		) {
			return fromLegacy;
		}
		return migrateLegacyMaterialType(fromLegacy);
	}
	return null;
}

function matchStyle(item: StyleCard, query: CatalogQuery): boolean {
	const { category, style, garment } = query;
	const cat = category ?? "all";

	if (cat === "suite") return false;

	if (cat !== "all") {
		const catMeta = catalogMeta.categories.find((c) => c.id === cat);
		if (catMeta?.labelKind && item.wovenTaxonomy.labelKind !== catMeta.labelKind) {
			return false;
		}
		if (
			catMeta?.materialType &&
			item.materialType !== catMeta.materialType
		) {
			return false;
		}
	}

	const kindFilter = resolveLabelKindFilter(query);
	if (kindFilter) {
		if (
			kindFilter === "main" ||
			kindFilter === "size" ||
			kindFilter === "care"
		) {
			if (item.wovenTaxonomy.labelKind !== kindFilter) return false;
		} else if (item.materialType !== (kindFilter as MaterialType)) {
			return false;
		}
	}

	if (query.foldMethod && item.wovenTaxonomy.wovenFoldMethod !== query.foldMethod) {
		return false;
	}
	if (query.fixMethod && item.wovenTaxonomy.fixMethod !== query.fixMethod) {
		return false;
	}
	if (
		query.installPlacement &&
		item.wovenTaxonomy.installPlacement !== query.installPlacement
	) {
		return false;
	}
	if (query.materialId && item.materialId !== query.materialId) {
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
	query: CatalogQuery,
): boolean {
	const cat = query.category ?? "all";

	if (cat !== "all" && cat !== "suite") return false;

	// Single-label craft facets only exist on individual styles, not suite rows.
	if (
		query.foldMethod ||
		query.fixMethod ||
		query.installPlacement ||
		query.materialId
	) {
		return false;
	}

	if (query.labelKind) {
		const targetKind = query.labelKind as LabelKind;
		if (!item.materials.some((mt) => materialTypeToLabelKind(mt) === targetKind)) {
			return false;
		}
	}

	if (
		query.materialType &&
		!item.materials.includes(query.materialType as MaterialType)
	) {
		return false;
	}

	if (query.style && !item.styleTags.includes(query.style as StyleTag)) {
		return false;
	}

	if (query.garment && !item.garmentTypes.includes(query.garment as GarmentType)) {
		return false;
	}

	return true;
}

export function filterCatalog(
	styles: StyleCard[],
	suites: SuiteCard[],
	query: CatalogQuery = {},
): CatalogListResponse {
	const category = query.category ?? "all";
	const style = query.style || null;
	const materialType = query.materialType || null;
	const labelKind = query.labelKind || null;
	const foldMethod = query.foldMethod || null;
	const fixMethod = query.fixMethod || null;
	const installPlacement = query.installPlacement || null;
	const materialId = query.materialId || null;
	const garment = query.garment || null;

	const filters = {
		category,
		style,
		materialType,
		labelKind,
		foldMethod,
		fixMethod,
		installPlacement,
		materialId,
		garment,
	};

	const filteredStyles = styles.filter((item) => matchStyle(item, filters));
	const filteredSuites = suites.filter((item) => matchSuite(item, filters));

	return {
		styles: filteredStyles,
		suites: filteredSuites,
		meta: catalogMeta,
		filters,
	};
}

export { catalogMeta };