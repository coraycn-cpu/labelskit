import {
	PRODUCT_TYPE_LABELS,
	type CatalogMeta,
	type MaterialType,
	type StyleCard,
	type SuiteCard,
} from "./types";
import { resolveBlankLabelFacePreview } from "../../shared/blank-label-face-preview";
import {
	DEFAULT_MATERIAL_IMAGE_KEYS,
	type MaterialRecord,
} from "../../shared/materials";
import {
	defaultTemplateSewingSpec,
	resolveWovenTaxonomyFromSpec,
} from "../../shared/sewing-spec";
import {
	FIX_METHOD_LABELS,
	FIX_METHOD_IDS,
	INSTALL_PLACEMENT_LABELS,
	INSTALL_PLACEMENT_IDS,
	LABEL_KIND_LABELS,
	LABEL_KIND_IDS,
	STANDARD_WOVEN_MATERIAL_SEEDS,
	WOVEN_FOLD_LABELS,
	WOVEN_FOLD_IDS,
} from "../../shared/woven-taxonomy";

export const MVP_MATERIALS: MaterialType[] = [
	"double_end_main_label",
	"single_end_main_label",
	"single_end_size_label",
	"single_end_care_label",
];

export const catalogMeta: CatalogMeta = {
	categories: [
		{ id: "all", label: "全部样式", kind: "all" },
		{
			id: "main",
			label: LABEL_KIND_LABELS.main,
			kind: "label_kind",
			labelKind: "main",
		},
		{
			id: "size",
			label: LABEL_KIND_LABELS.size,
			kind: "label_kind",
			labelKind: "size",
		},
		{
			id: "care",
			label: LABEL_KIND_LABELS.care,
			kind: "label_kind",
			labelKind: "care",
		},
		{ id: "suite", label: "品牌套装", kind: "suite" },
	],
	styleTags: [
		{ id: "minimal", label: "极简" },
		{ id: "street", label: "街头" },
		{ id: "vintage", label: "复古" },
		{ id: "sport", label: "运动" },
		{ id: "natural", label: "自然" },
	],
	materialTypes: MVP_MATERIALS.map((id) => ({
		id,
		label: PRODUCT_TYPE_LABELS[id],
	})),
	labelKinds: LABEL_KIND_IDS.map((id) => ({
		id,
		label: LABEL_KIND_LABELS[id],
	})),
	foldMethods: WOVEN_FOLD_IDS.map((id) => ({
		id,
		label: WOVEN_FOLD_LABELS[id],
	})),
	fixMethods: FIX_METHOD_IDS.map((id) => ({
		id,
		label: FIX_METHOD_LABELS[id],
	})),
	installPlacements: INSTALL_PLACEMENT_IDS.map((id) => ({
		id,
		label: INSTALL_PLACEMENT_LABELS[id],
	})),
	garmentTypes: [
		{ id: "tee", label: "T 恤" },
		{ id: "hoodie", label: "卫衣" },
		{ id: "shirt", label: "衬衫" },
		{ id: "jacket", label: "夹克" },
		{ id: "pants", label: "长裤" },
		{ id: "dress", label: "连衣裙" },
		{ id: "skirt", label: "半裙" },
		{ id: "bag", label: "包袋" },
	],
	mvpMaterials: MVP_MATERIALS,
};

const now = "2026-12-13T00:00:00.000Z";

function wovenMaterialRecord(
	seed: (typeof STANDARD_WOVEN_MATERIAL_SEEDS)[number],
): MaterialRecord {
	return {
		id: seed.id,
		slug: seed.slug,
		name: seed.name,
		imageAssetKey: DEFAULT_MATERIAL_IMAGE_KEYS[seed.id] ?? null,
		colors: [{ id: "natural", label: "本白", swatch: "#f5f2eb" }],
		composition: seed.composition,
		description: seed.description,
		compatibleProductTypes: MVP_MATERIALS,
		status: "published",
		createdAt: now,
		updatedAt: now,
	};
}

/** 材料主数据种子（图/颜色/成分；可跨类型复用） */
export const materialSeed: MaterialRecord[] = [
	...STANDARD_WOVEN_MATERIAL_SEEDS.map(wovenMaterialRecord),
	{
		id: "mat-poly-damask",
		slug: "polyester-damask",
		name: "涤纶织唛",
		imageAssetKey: DEFAULT_MATERIAL_IMAGE_KEYS["mat-poly-damask"] ?? null,
		colors: [
			{ id: "natural", label: "本白", swatch: "#f5f2eb" },
			{ id: "black", label: "黑色", swatch: "#1a1a1a" },
			{ id: "navy", label: "藏青", swatch: "#1e2a44" },
		],
		composition: "100% Polyester",
		description: "常用织唛底布，可配套主唛/码标",
		compatibleProductTypes: [
			"double_end_main_label",
			"single_end_main_label",
			"single_end_size_label",
		],
		status: "published",
		createdAt: now,
		updatedAt: now,
	},
	{
		id: "mat-high-density",
		slug: "high-density-woven",
		name: "高密织唛",
		imageAssetKey: DEFAULT_MATERIAL_IMAGE_KEYS["mat-high-density"] ?? null,
		colors: [
			{ id: "bleach", label: "漂白", swatch: "#fafafa" },
			{ id: "black", label: "黑色", swatch: "#111111" },
		],
		composition: "100% Polyester · 高密",
		description: "挺度更高的织唛，适合两端缝主唛",
		compatibleProductTypes: [
			"double_end_main_label",
			"single_end_main_label",
		],
		status: "published",
		createdAt: now,
		updatedAt: now,
	},
	{
		id: "mat-satin-care",
		slug: "polyester-satin-care",
		name: "涤纶缎面洗标带",
		imageAssetKey: DEFAULT_MATERIAL_IMAGE_KEYS["mat-satin-care"] ?? null,
		colors: [
			{ id: "white", label: "白色", swatch: "#ffffff" },
			{ id: "black", label: "黑色", swatch: "#111111" },
		],
		composition: "100% Polyester Satin",
		description: "印唛洗水标常用带材",
		compatibleProductTypes: ["single_end_care_label"],
		status: "published",
		createdAt: now,
		updatedAt: now,
	},
	{
		id: "mat-narrow-satin",
		slug: "narrow-satin-size",
		name: "缎面窄幅",
		imageAssetKey: DEFAULT_MATERIAL_IMAGE_KEYS["mat-narrow-satin"] ?? null,
		colors: [{ id: "natural", label: "本白", swatch: "#f5f2eb" }],
		composition: "100% Polyester",
		description: "码标窄条",
		compatibleProductTypes: ["single_end_size_label"],
		status: "published",
		createdAt: now,
		updatedAt: now,
	},
];

function sizeLabel(spec: ReturnType<typeof defaultTemplateSewingSpec>): string {
	return `${spec.finishedWidthMm}×${spec.finishedHeightMm}mm`;
}

function foldLabel(mt: MaterialType): string {
	const spec = defaultTemplateSewingSpec(mt);
	return WOVEN_FOLD_LABELS[
		resolveWovenTaxonomyFromSpec(mt, spec).wovenFoldMethod
	];
}

function attachWovenTaxonomy(
	card: Omit<StyleCard, "wovenTaxonomy" | "facePreview">,
): StyleCard {
	const spec = defaultTemplateSewingSpec(card.materialType);
	return {
		...card,
		wovenTaxonomy: resolveWovenTaxonomyFromSpec(card.materialType, spec),
		facePreview: resolveBlankLabelFacePreview(
			card.materialType,
			card.preview.brandMark,
			spec,
			card.preview,
		),
	};
}

const styleSeedBase: Omit<StyleCard, "wovenTaxonomy" | "facePreview">[] = [
	{
		id: "tpl-double-end-main-minimal",
		slug: "double-end-main-minimal-white",
		name: "极简白底两端缝主唛",
		materialType: "double_end_main_label",
		materialId: "mat-high-density",
		styleTags: ["minimal"],
		garmentTypes: ["tee", "hoodie", "shirt"],
		preview: {
			brandMark: "YOUR BRAND",
			subtitle: "DOUBLE-END MAIN",
			tone: "paper",
		},
		defaultMaterial: "高密织唛",
		defaultSize: sizeLabel(defaultTemplateSewingSpec("double_end_main_label")),
		defaultFold: foldLabel("double_end_main_label"),
		defaultSewPlacement: defaultTemplateSewingSpec("double_end_main_label")
			.sewPlacement,
		moq: 50,
		referencePriceCents: 28,
		supportsSuite: true,
		suiteMaterials: [
			"double_end_main_label",
			"single_end_size_label",
			"single_end_care_label",
		],
		status: "published",
	},
	{
		id: "tpl-single-end-main-street",
		slug: "single-end-main-street",
		name: "街头单端缝主唛",
		materialType: "single_end_main_label",
		materialId: "mat-poly-damask",
		styleTags: ["street"],
		garmentTypes: ["tee", "hoodie", "jacket"],
		preview: {
			brandMark: "STREET",
			subtitle: "SINGLE-END MAIN",
			tone: "ink",
		},
		defaultMaterial: "涤纶织唛",
		defaultSize: sizeLabel(defaultTemplateSewingSpec("single_end_main_label")),
		defaultFold: foldLabel("single_end_main_label"),
		defaultSewPlacement: defaultTemplateSewingSpec("single_end_main_label")
			.sewPlacement,
		moq: 50,
		referencePriceCents: 26,
		supportsSuite: true,
		suiteMaterials: [
			"single_end_main_label",
			"single_end_size_label",
			"single_end_care_label",
		],
		status: "published",
	},
	{
		id: "tpl-size-pip-minimal",
		slug: "size-pip-minimal",
		name: "极简 Size Pip 码标",
		materialType: "single_end_size_label",
		materialId: "mat-narrow-satin",
		styleTags: ["minimal"],
		garmentTypes: ["tee", "hoodie", "shirt"],
		preview: { brandMark: "M", subtitle: "SIZE PIP", tone: "paper" },
		defaultMaterial: "缎面窄幅",
		defaultSize: sizeLabel(defaultTemplateSewingSpec("single_end_size_label")),
		defaultFold: foldLabel("single_end_size_label"),
		defaultSewPlacement: defaultTemplateSewingSpec("single_end_size_label")
			.sewPlacement,
		moq: 50,
		referencePriceCents: 12,
		supportsSuite: true,
		suiteMaterials: ["single_end_size_label", "double_end_main_label"],
		status: "published",
	},
	{
		id: "tpl-care-bilingual-minimal",
		slug: "eu-us-bilingual-minimal-care",
		name: "欧美双语极简洗水标",
		materialType: "single_end_care_label",
		materialId: "mat-satin-care",
		styleTags: ["minimal"],
		garmentTypes: ["tee", "hoodie", "jacket", "pants"],
		preview: {
			brandMark: "CARE",
			subtitle: "COMPOSITION",
			tone: "linen",
		},
		defaultMaterial: "涤纶缎面洗标带",
		defaultSize: sizeLabel(defaultTemplateSewingSpec("single_end_care_label")),
		defaultFold: foldLabel("single_end_care_label"),
		defaultSewPlacement: defaultTemplateSewingSpec("single_end_care_label")
			.sewPlacement,
		moq: 50,
		referencePriceCents: 18,
		supportsSuite: true,
		suiteMaterials: [
			"single_end_care_label",
			"double_end_main_label",
			"single_end_size_label",
		],
		status: "published",
	},
	{
		id: "tpl-care-natural",
		slug: "natural-fiber-care",
		name: "自然纤维洗水标",
		materialType: "single_end_care_label",
		materialId: "mat-satin-care",
		styleTags: ["natural"],
		garmentTypes: ["dress", "shirt", "pants"],
		preview: {
			brandMark: "FIBER",
			subtitle: "100% COTTON",
			tone: "moss",
		},
		defaultMaterial: "涤纶缎面洗标带",
		defaultSize: sizeLabel(defaultTemplateSewingSpec("single_end_care_label")),
		defaultFold: foldLabel("single_end_care_label"),
		defaultSewPlacement: defaultTemplateSewingSpec("single_end_care_label")
			.sewPlacement,
		moq: 50,
		referencePriceCents: 18,
		supportsSuite: true,
		suiteMaterials: [
			"single_end_care_label",
			"single_end_main_label",
			"single_end_size_label",
		],
		status: "published",
	},
	{
		id: "tpl-size-sport",
		slug: "sport-size-pip",
		name: "运动 Size Pip 码标",
		materialType: "single_end_size_label",
		materialId: "mat-poly-damask",
		styleTags: ["sport"],
		garmentTypes: ["tee", "hoodie", "pants"],
		preview: { brandMark: "L", subtitle: "SPORT SIZE", tone: "ochre" },
		defaultMaterial: "涤纶织唛",
		defaultSize: sizeLabel(defaultTemplateSewingSpec("single_end_size_label")),
		defaultFold: foldLabel("single_end_size_label"),
		defaultSewPlacement: defaultTemplateSewingSpec("single_end_size_label")
			.sewPlacement,
		moq: 50,
		referencePriceCents: 12,
		supportsSuite: false,
		status: "published",
	},
	{
		id: "tpl-double-end-vintage",
		slug: "vintage-double-end-main",
		name: "复古两端缝主唛",
		materialType: "double_end_main_label",
		materialId: "mat-poly-damask",
		styleTags: ["vintage"],
		garmentTypes: ["jacket", "shirt", "bag"],
		preview: {
			brandMark: "ARCHIVE",
			subtitle: "WOVEN",
			tone: "ochre",
		},
		defaultMaterial: "涤纶织唛",
		defaultSize: sizeLabel(defaultTemplateSewingSpec("double_end_main_label")),
		defaultFold: foldLabel("double_end_main_label"),
		defaultSewPlacement: defaultTemplateSewingSpec("double_end_main_label")
			.sewPlacement,
		moq: 50,
		referencePriceCents: 30,
		supportsSuite: true,
		suiteMaterials: [
			"double_end_main_label",
			"single_end_size_label",
			"single_end_care_label",
		],
		status: "published",
	},
];

export const styleSeed: StyleCard[] = styleSeedBase.map(attachWovenTaxonomy);

export const suiteSeed: SuiteCard[] = [
	{
		id: "suite-minimal-three",
		slug: "minimal-three-piece",
		name: "极简三件套",
		styleTags: ["minimal"],
		garmentTypes: ["tee", "hoodie"],
		preview: { brandMark: "SET", subtitle: "MAIN+SIZE+CARE", tone: "paper" },
		materials: [
			"double_end_main_label",
			"single_end_size_label",
			"single_end_care_label",
		],
		moq: 50,
		referencePriceLabel: "套装参考价",
		referencePriceCents: 52,
		status: "published",
	},
	{
		id: "suite-street-three",
		slug: "street-three-piece",
		name: "街头三件套",
		styleTags: ["street"],
		garmentTypes: ["tee", "hoodie", "jacket"],
		preview: { brandMark: "SET", subtitle: "STREET", tone: "ink" },
		materials: [
			"single_end_main_label",
			"single_end_size_label",
			"single_end_care_label",
		],
		moq: 50,
		referencePriceLabel: "套装参考价",
		referencePriceCents: 48,
		status: "published",
	},
];
