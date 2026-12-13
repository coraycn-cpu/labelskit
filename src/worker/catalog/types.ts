/** Re-export shared catalog types for Worker modules. */
export type {
	CatalogCategory,
	CatalogFacetOption,
	CatalogListResponse,
	CatalogMeta,
	GarmentType,
	MaterialType,
	StyleCard,
	StylePreview,
	StyleTag,
	SuiteCard,
} from "../../shared/catalog";

export {
	PRODUCT_TYPE_IDS,
	PRODUCT_TYPE_LABELS,
	isCareLabelType,
	isMainLabelType,
	isProductTypeId,
	isSizeLabelType,
	migrateLegacyMaterialType,
} from "../../shared/catalog";
