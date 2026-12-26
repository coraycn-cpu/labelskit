import type { GarmentType, MaterialType } from "./catalog";
import type { WovenTaxonomyFields } from "./woven-taxonomy";
import type { ProjectEntryOrigin } from "./custom-defaults";
import type { ItemContent } from "./item-content";
import type { UploadFileKind } from "./upload-source";
import type {
	ParameterPresetRecord,
	ParameterSchemaRecord,
} from "./template-admin";
import type { ItemParamConfirmations } from "./param-confirm";
import type { ProjectQuoteResponse } from "./quote";
import type { DesignExportPackage, WorkOrderBundle } from "./work-order";

/** Project-level shared context (PDR §8.2) — placeholders in Phase 2. */
export interface DesignProjectContext {
	brandName: string;
	styleCode: string;
	garmentTypes: GarmentType[];
	targetLanguages: string[];
	salesMarket: string;
	sourceStyleId: string;
	sourceStyleName: string;
	sourceStyleSlug: string;
	sourceSuiteId?: string;
	sourceSuiteName?: string;
	/** 项目创建来源，影响多物料 companion 解析 */
	entryOrigin?: ProjectEntryOrigin;
	/** 客户提交意向：先打样看实物 / 确认直接大货 */
	orderMode?: "sample_first" | "bulk_direct";
	/** 客户提交时的工艺/颜色/交期备注 */
	customerNote?: string;
	/** 客户联系人 */
	contactName?: string;
	/** 客户联系方式（微信 / 手机 / 邮箱） */
	contactInfo?: string;
}

/** Per-item production parameters (PDR §7.4, §8.3). */
export interface DesignItemParams {
	materialType: MaterialType;
	templateId: string;
	templateSlug: string;
	templateName: string;
	/** 材料主数据 id（可空：仅有 material 文案） */
	materialId?: string | null;
	material: string;
	finishedWidthMm: number;
	finishedHeightMm: number;
	expandedWidthMm: number;
	expandedHeightMm: number;
	foldMethod: string;
	process: string;
	sewPlacement: string;
	sewEdge: string;
	seamAllowanceMm: number;
	/** 两端/单端 Fold Back（mm） */
	foldBackMm?: number;
	/** 码标 Size Pip 可见高（mm） */
	sizePipMm?: number;
	quantity: number;
	/** Canvas-synced fold line (0–1 from top); optional until Phase 4+. */
	foldLineRatio?: number;
	/** Canvas-synced safety inset (mm). */
	safetyInsetMm?: number;
	/** Canvas-synced sew guide offset from top (mm). */
	sewGuideOffsetMm?: number;
	leadTimeDaysMin: number;
	leadTimeDaysMax: number;
	moq: number;
	referencePriceCents: number;
	referencePriceNote: string;
	/** Phase 6：关键生产参数确认（未齐不可锁定最终价） */
	paramConfirmations?: ItemParamConfirmations;
	/** 空白标锁定的可选尺寸档（来自后台 sewingSpec.sizePresets） */
	blankLabelSizePresets?: {
		label: string;
		widthMm: number;
		heightMm: number;
	}[];
	/** 无尺寸档时，成品尺寸允许调整的范围（空白标成品 ± 类型上限） */
	blankLabelSizeBounds?: {
		minWidthMm: number;
		maxWidthMm: number;
		minHeightMm: number;
		maxHeightMm: number;
	};
	/** 进画板后可查看空白标实物案例图 */
	physicalCaseAssetKey?: string | null;
	/** 空白标锁定的织唛四轴（客户只读） */
	wovenTaxonomy?: WovenTaxonomyFields;
	/** 工厂可读的一句规格摘要 */
	wovenSpecSummary?: string;
	/** 后台空白标可选：客户可编辑区（mm，相对成品左上）；缺省由画布推算 */
	editableRegionMm?: EditableRegionMm;
}

/** 客户画板可编辑区矩形（毫米） */
export interface EditableRegionMm {
	left: number;
	top: number;
	width: number;
	height: number;
}

export type DetailPreviewMode = "flat" | "fold" | "garment";

export interface ModifiableField {
	id: string;
	label: string;
}

export interface RecommendedMaterial {
	materialType: MaterialType;
	label: string;
	styleId: string;
	styleName: string;
	reason: string;
}

export interface StyleDetailExtras {
	applicableGarmentLabel: string;
	expandedSizeLabel: string;
	/** 材质 · 折法 · 固定 · 安装位置 */
	wovenSpecSummary: string;
	process: string;
	defaultLanguages: string;
	leadTimeLabel: string;
	previewAspectRatio: number;
	modifiableFields: ModifiableField[];
	recommendedMaterials: RecommendedMaterial[];
}

export interface StyleDetailPayload {
	styleId: string;
	templateVersion?: number;
	projectDefaults: DesignProjectContext;
	itemDefaults: DesignItemParams;
	extras: StyleDetailExtras;
	parameterPresets?: ParameterPresetRecord[];
	activePresetId?: string;
	parameterSchema?: ParameterSchemaRecord | null;
}

export interface CreateProjectFromDetailBody {
	sourceStyleId: string;
	projectContext?: Partial<DesignProjectContext>;
	itemParams?: Partial<DesignItemParams>;
}

export interface CreateProjectFromSuiteBody {
	suiteId: string;
	projectContext?: Partial<DesignProjectContext>;
	/** 应用到套装内全部物料行（如统一数量） */
	itemParams?: Partial<DesignItemParams>;
}

export interface CreateProjectFromSelectionBody {
	/** 已发布样式的 ID，主唛、码标、洗标各一款。 */
	items: Array<{ styleId: string }>;
}

export interface CreateProjectFromCustomBody {
	materialType: MaterialType;
	projectContext?: Partial<DesignProjectContext>;
	itemParams?: Partial<DesignItemParams>;
}

export interface CreateProjectFromUploadBody {
	materialType: MaterialType;
	fileName: string;
	mimeType: string;
	kind: UploadFileKind;
	projectContext?: Partial<DesignProjectContext>;
}

export interface CopyProjectBody {
	name?: string;
	projectContext?: Partial<DesignProjectContext>;
	/** 应用到全部物料行 */
	contentPatch?: Partial<ItemContent>;
	paramsPatch?: Partial<DesignItemParams>;
	itemOverrides?: Array<{
		materialType: MaterialType;
		params?: Partial<DesignItemParams>;
		content?: Partial<ItemContent>;
	}>;
}

export interface ProjectListEntry {
	id: string;
	name: string;
	status: string;
	entryOrigin?: ProjectEntryOrigin;
	brandName?: string;
	styleCode?: string;
	orderMode?: "sample_first" | "bulk_direct";
	customerNote?: string;
	contactName?: string;
	contactInfo?: string;
	itemCount: number;
	createdAt: string;
	updatedAt: string;
}

export interface ProjectListResponse {
	projects: ProjectListEntry[];
}

export interface RegisterUploadBody {
	fileName: string;
	mimeType: string;
	kind: UploadFileKind;
	/** 可选：小图 base64，Worker 写入 R2 FILES */
	fileBase64?: string;
}

export interface ConfirmUploadBody {
	confirmRecognition: boolean;
	confirmForDesign: boolean;
}

export interface DesignProjectRecord {
	id: string;
	name: string;
	status: string;
	context: DesignProjectContext;
	createdAt: string;
}

export interface DesignItemRecord {
	id: string;
	projectId: string;
	templateId: string | null;
	source: string;
	materialType: MaterialType;
	name: string;
	params: DesignItemParams;
	content: ItemContent;
	/** Optimistic save versions, independent of status and of the other field. */
	saveVersions?: { content: string; params: string };
	status: string;
	sortOrder: number;
}

export interface UpdateDesignItemContentBody {
	content: Partial<ItemContent>;
	expectedVersion?: string;
}

export interface CreateProjectResponse {
	project: DesignProjectRecord;
	firstItem: DesignItemRecord;
}

export interface ProjectBundleResponse {
	project: DesignProjectRecord;
	items: DesignItemRecord[];
}

export interface AddProjectItemBody {
	materialType: MaterialType;
	/** 指定已发布样式；省略时使用项目原有的快速添加规则。 */
	styleId?: string;
}

export interface AddProjectItemResponse extends ProjectBundleResponse {
	addedItemId: string;
}

export interface UpdateDesignItemParamsBody {
	params: Partial<DesignItemParams>;
	expectedVersion?: string;
}

export type ProjectOrderStatus =
	| "draft"
	| "designing"
	| "pending_confirm"
	| "pending_quote";

export interface SubmitProjectBody {
	/** 用户已在界面确认全部报价（仍受生产检查门禁） */
	confirmQuote?: boolean;
	/** 客户提交意向：先打样看实物 / 确认直接大货 */
	orderMode?: "sample_first" | "bulk_direct";
	/** 客户备注（工艺/颜色/交期说明） */
	customerNote?: string;
	/** 客户联系人 */
	contactName?: string;
	/** 客户联系方式（微信 / 手机 / 邮箱） */
	contactInfo?: string;
}

export interface SubmitProjectResponse {
	project: DesignProjectRecord;
	quote: ProjectQuoteResponse;
	workOrders: WorkOrderBundle;
	exportHint: string;
}

export type { ProjectQuoteResponse, WorkOrderBundle, DesignExportPackage };