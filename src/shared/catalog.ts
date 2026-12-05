/** Shared catalog types — API response shapes for Worker + SPA. */

export type MaterialType =
	| "care_label"
	| "main_label"
	| "size_label"
	| "hangtag";

export type StyleTag =
	| "minimal"
	| "street"
	| "vintage"
	| "sport"
	| "natural";

export type GarmentType =
	| "tee"
	| "hoodie"
	| "shirt"
	| "jacket"
	| "pants"
	| "dress"
	| "skirt"
	| "bag";

export interface StylePreview {
	brandMark: string;
	subtitle?: string;
	tone: "paper" | "ink" | "linen" | "moss" | "ochre";
}

export interface StyleCard {
	id: string;
	slug: string;
	name: string;
	materialType: MaterialType;
	styleTags: StyleTag[];
	garmentTypes: GarmentType[];
	preview: StylePreview;
	defaultMaterial: string;
	defaultSize: string;
	defaultFold: string;
	defaultSewPlacement: string;
	moq: number;
	/** Reference unit price in USD cents */
	referencePriceCents: number;
	supportsSuite: boolean;
	suiteMaterials?: MaterialType[];
	isPlaceholder?: boolean;
	status: "published" | "draft";
}

export interface SuiteCard {
	id: string;
	slug: string;
	name: string;
	styleTags: StyleTag[];
	garmentTypes: GarmentType[];
	preview: StylePreview;
	materials: MaterialType[];
	moq: number;
	referencePriceLabel: string;
	referencePriceCents: number;
	status: "published" | "draft";
}

export interface CatalogCategory {
	id: string;
	label: string;
	materialType?: MaterialType;
	kind: "all" | "material" | "suite";
}

export interface CatalogFacetOption {
	id: string;
	label: string;
}

export interface CatalogMeta {
	categories: CatalogCategory[];
	styleTags: CatalogFacetOption[];
	materialTypes: CatalogFacetOption[];
	garmentTypes: CatalogFacetOption[];
	mvpMaterials: MaterialType[];
}

export interface CatalogListResponse {
	styles: StyleCard[];
	suites: SuiteCard[];
	meta: CatalogMeta;
	filters: {
		category: string;
		style: string | null;
		materialType: string | null;
		garment: string | null;
	};
}
