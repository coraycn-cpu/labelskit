import type { GarmentType, MaterialType, StylePreview, StyleTag } from "./catalog";
import type { DesignItemParams } from "./design";
import type { TemplateSewingSpecValues } from "./sewing-spec";

export type TemplateVersionStatus = "draft" | "published" | "archived";

export type PresetKind = "default" | "recommended" | "custom";

export interface ParamFieldOption {
	value: string;
	label: string;
}

export type ParamFieldType = "text" | "number" | "select";

export interface ParamFieldDef {
	key: keyof DesignItemParams | string;
	label: string;
	type: ParamFieldType;
	/** For select fields */
	options?: ParamFieldOption[];
	min?: number;
	max?: number;
	required?: boolean;
	/** 前台默认改法：画布 vs 必须表单（对齐 product-parameters.md） */
	editSurface?: "canvas" | "form";
}

export interface ParameterSchemaRecord {
	id: string;
	materialType: MaterialType;
	label: string;
	fields: ParamFieldDef[];
	updatedAt: string;
}

export interface ParameterPresetRecord {
	id: string;
	templateId: string;
	versionId: string;
	name: string;
	kind: PresetKind;
	isDefault: boolean;
	/** Partial overrides on top of template default item params */
	itemParams: Partial<DesignItemParams>;
	displaySize?: string;
	displayMaterial?: string;
	sortOrder: number;
}

export interface TemplateRelationRecord {
	id: string;
	templateId: string;
	relatedTemplateId: string;
	materialType: MaterialType;
	sortOrder: number;
	reason: string;
}

export interface ProductTemplateRecord {
	id: string;
	slug: string;
	name: string;
	materialType: MaterialType;
	/** 绑定材料主数据 */
	materialId: string | null;
	styleTags: StyleTag[];
	garmentTypes: GarmentType[];
	preview: StylePreview;
	defaultMaterial: string;
	defaultSize: string;
	defaultFold: string;
	defaultSewPlacement: string;
	/** 规格数值：成品尺寸、折/缝分段、车缝位、示意图 */
	sewingSpec: TemplateSewingSpecValues;
	moq: number;
	referencePriceCents: number;
	supportsSuite: boolean;
	suiteMaterials: MaterialType[];
	isPlaceholder?: boolean;
	status: TemplateVersionStatus;
	activeVersionId: string | null;
	activeVersion: number;
	createdAt: string;
	updatedAt: string;
}

export interface TemplateVersionRecord {
	id: string;
	templateId: string;
	version: number;
	status: TemplateVersionStatus;
	changelog: string;
	publishedAt: string | null;
	createdAt: string;
}

export interface StyleSuiteRecord {
	id: string;
	slug: string;
	name: string;
	styleTags: StyleTag[];
	garmentTypes: GarmentType[];
	preview: StylePreview;
	materials: MaterialType[];
	memberTemplateIds: string[];
	moq: number;
	referencePriceLabel: string;
	referencePriceCents: number;
	status: TemplateVersionStatus;
	createdAt: string;
	updatedAt: string;
}

export interface PublishCheckResult {
	ok: boolean;
	errors: string[];
	warnings: string[];
}

export interface AdminTemplateBundle {
	template: ProductTemplateRecord;
	version: TemplateVersionRecord;
	presets: ParameterPresetRecord[];
	relations: TemplateRelationRecord[];
	schema: ParameterSchemaRecord | null;
}