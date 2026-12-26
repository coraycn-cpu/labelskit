import type { MaterialType } from "../../shared/catalog";
import type { DesignItemParams } from "../../shared/design";
import type { SampleAnalysisResult, SampleDraftGuard } from "../../shared/sample-analysis";
import type { WovenTaxonomyFields } from "../../shared/woven-taxonomy";
import type {
	AdminTemplateBundle,
	ParameterSchemaRecord,
	PresetKind,
	ProductTemplateRecord,
	PublishCheckResult,
	StyleSuiteRecord,
	TemplateRelationRecord,
} from "../../shared/template-admin";

import { userFacingThrownError } from "../../shared/api-errors";

const ADMIN_TOKEN_STORAGE = "labelskit:admin-token";

const ADMIN_ERROR_ALIASES: Record<string, string> = {
	admin_request_failed: "后台请求失败",
	sample_ai_not_configured: "当前环境未启用实样图 AI 解析，仍可手工填写和发布。",
	sample_ai_failed: "解析服务暂不可用，可重试或继续手工填写。",
	sample_ai_timeout: "解析超时，可稍后重试或继续手工填写。",
	sample_ai_invalid_result: "模型没有返回可校验的结果，可换清晰图片重试。",
	sample_draft_changed: "草稿或实样图已经变更，请重新打开这份草稿再操作。",
	sample_draft_required: "仅草稿可以解析实样图。",
	sample_dimensions_invalid: "成品宽高不在当前缝制类型的规格范围内，请核对后手工填写。",
	sample_image_mismatch: "此图片不是这份草稿当前的实样图，请重新上传或刷新。",
	sample_image_missing: "存储中找不到此图片，请重新上传。",
	sample_image_required: "请先上传实样图。",
	sample_image_unsupported: "AI 解析支持不超过 4 MB 的真实 JPG 或 PNG，仍可手工填写。",
	sample_reference_invalid: "实样参考无法保存，请核对图片、文字长度和图标。",
	sample_taxonomy_invalid: "请先确认草稿中的标种及固定方式。",
	name_required: "请填写名称",
	slug_already_exists: "Slug 已存在，请更换其他标识",
	material_in_use: "该材质正被空白标使用，请先解除关联再删除",
	material_not_found: "未找到该材质",
	suite_not_found: "未找到该品牌套装",
	suite_needs_published_members: "发布套装前至少需要选择 1 件已发布的空白标",
	cannot_delete_published: "已发布项目不可直接删除，请先下架为草稿",
	goods_not_found: "未找到该常规商品",
	file_required: "请选择图片文件",
	image_required: "仅支持上传图片文件",
	cannot_remove_published_sample_image: "已发布模板不可移除实物案例图，请先下架为草稿后再移除。",
	published_template_invalid: "已发布模板保存失败：请核对名称、Slug、价格、MOQ、材质与可印区。",
};

export function explainAdminError(message: string): string {
	if (message.startsWith("admin_request_failed:")) {
		return `${ADMIN_ERROR_ALIASES.admin_request_failed}（${message.split(":")[1] ?? ""}）`;
	}
	if (message.startsWith("published_template_invalid:")) {
		return `${ADMIN_ERROR_ALIASES.published_template_invalid}（${message.slice("published_template_invalid:".length)}）`;
	}
	return ADMIN_ERROR_ALIASES[message] ?? userFacingThrownError(message);
}

export function getAdminToken(): string {
	if (typeof sessionStorage === "undefined") return "";
	return sessionStorage.getItem(ADMIN_TOKEN_STORAGE) ?? "";
}

export function setAdminToken(token: string): void {
	sessionStorage.setItem(ADMIN_TOKEN_STORAGE, token.trim());
}

export function clearAdminToken(): void {
	sessionStorage.removeItem(ADMIN_TOKEN_STORAGE);
}

function adminHeaders(extra?: HeadersInit): HeadersInit {
	const token = getAdminToken();
	return {
		"Content-Type": "application/json",
		...(token ? { "X-Admin-Token": token } : {}),
		...extra,
	};
}

async function json<T>(
	url: string,
	init?: RequestInit,
): Promise<T> {
	const res = await fetch(url, {
		...init,
		headers: adminHeaders(init?.headers),
	});
	if (!res.ok) {
		const body = (await res.json().catch(() => ({}))) as {
			error?: string;
			errors?: string[];
		};
		if (body.error && Array.isArray(body.errors) && body.errors.length > 0) {
			throw new Error(`${body.error}:${body.errors.join("；")}`);
		}
		throw new Error(body.error ?? `admin_request_failed:${res.status}`);
	}
	return res.json() as Promise<T>;
}

export interface AdminAuthStatus {
	required: boolean;
	/** Worker 是否已绑定 ADMIN_TOKEN 密钥 */
	configured: boolean;
	env: string;
}

export function fetchAdminAuthStatus(): Promise<AdminAuthStatus> {
	return json("/api/admin/auth-status");
}

export function listAdminTemplates(): Promise<{
	templates: ProductTemplateRecord[];
}> {
	return json("/api/admin/templates");
}

export function fetchAdminTemplate(
	id: string,
): Promise<AdminTemplateBundle & { version: AdminTemplateBundle["version"] }> {
	return json(`/api/admin/templates/${encodeURIComponent(id)}`);
}

export function createAdminTemplate(body: {
	name: string;
	materialType: MaterialType;
	slug?: string;
	materialId?: string | null;
	defaultMaterial?: string;
	sewingSpec?: ProductTemplateRecord["sewingSpec"];
	preview?: ProductTemplateRecord["preview"];
	moq?: number;
	referencePriceCents?: number;
	styleTags?: ProductTemplateRecord["styleTags"];
	garmentTypes?: ProductTemplateRecord["garmentTypes"];
}): Promise<{ template: ProductTemplateRecord }> {
	return json("/api/admin/templates", {
		method: "POST",
		body: JSON.stringify(body),
	});
}

export function updateAdminTemplate(
	id: string,
	body: Partial<ProductTemplateRecord> & { sampleDraftGuard?: SampleDraftGuard },
): Promise<{ template: ProductTemplateRecord }> {
	return json(`/api/admin/templates/${encodeURIComponent(id)}`, {
		method: "PATCH",
		body: JSON.stringify(body),
	});
}

export async function uploadAdminBlankLabelPhysicalCaseImage(
	templateId: string,
	file: File,
): Promise<{ template: ProductTemplateRecord }> {
	const form = new FormData();
	form.append("file", file);
	const token = getAdminToken();
	const res = await fetch(
		`/api/admin/templates/${encodeURIComponent(templateId)}/physical-case-image`,
		{
			method: "POST",
			headers: token ? { "X-Admin-Token": token } : undefined,
			body: form,
		},
	);
	const body = (await res.json().catch(() => ({}))) as {
		error?: string;
		template?: ProductTemplateRecord;
	};
	if (!res.ok) {
		throw new Error(body.error ?? `admin_request_failed:${res.status}`);
	}
	return { template: body.template! };
}

export function deleteAdminBlankLabelPhysicalCaseImage(
	templateId: string,
): Promise<{ template: ProductTemplateRecord }> {
	return json(
		`/api/admin/templates/${encodeURIComponent(templateId)}/physical-case-image`,
		{ method: "DELETE" },
	);
}

export function analyzeAdminBlankLabelSample(
	id: string,
	assetKey: string,
	taxonomy: Pick<WovenTaxonomyFields, "labelKind" | "fixMethod">,
): Promise<SampleAnalysisResult> {
	return json(`/api/admin/templates/${encodeURIComponent(id)}/physical-case-analysis`, {
		method: "POST",
		body: JSON.stringify({ assetKey, taxonomy }),
	});
}

export async function fetchAdminBlankLabelSamplePreview(id: string, key: string, signal: AbortSignal): Promise<Blob> {
	const res = await fetch(
		`/api/admin/templates/${encodeURIComponent(id)}/physical-case-image?key=${encodeURIComponent(key)}`,
		{ headers: adminHeaders(), signal },
	);
	if (!res.ok) {
		const body = (await res.json().catch(() => ({}))) as { error?: string };
		throw new Error(body.error ?? `admin_request_failed:${res.status}`);
	}
	return res.blob();
}

export function deleteAdminTemplate(id: string): Promise<{ ok: boolean }> {
	return json(`/api/admin/templates/${encodeURIComponent(id)}`, {
		method: "DELETE",
	});
}

export function publishCheckTemplate(
	id: string,
): Promise<PublishCheckResult> {
	return json(`/api/admin/templates/${encodeURIComponent(id)}/publish-check`, {
		method: "POST",
		body: "{}",
	});
}

export function publishTemplate(
	id: string,
	changelog?: string,
): Promise<{ ok: boolean; warnings: string[]; template: ProductTemplateRecord }> {
	return json(`/api/admin/templates/${encodeURIComponent(id)}/publish`, {
		method: "POST",
		body: JSON.stringify({ changelog }),
	});
}

export function unpublishTemplate(id: string): Promise<{ ok: boolean }> {
	return json(`/api/admin/templates/${encodeURIComponent(id)}/unpublish`, {
		method: "POST",
		body: "{}",
	});
}

export function newTemplateVersion(
	id: string,
	changelog?: string,
): Promise<{ template: ProductTemplateRecord }> {
	return json(`/api/admin/templates/${encodeURIComponent(id)}/new-version`, {
		method: "POST",
		body: JSON.stringify({ changelog }),
	});
}

export function saveTemplateRelations(
	id: string,
	relations: Omit<TemplateRelationRecord, "id" | "templateId">[],
): Promise<{ relations: TemplateRelationRecord[] }> {
	return json(`/api/admin/templates/${encodeURIComponent(id)}/relations`, {
		method: "PUT",
		body: JSON.stringify({ relations }),
	});
}

export function addTemplatePreset(
	templateId: string,
	body: {
		name: string;
		kind?: PresetKind;
		isDefault?: boolean;
		itemParams?: Partial<DesignItemParams>;
		displaySize?: string;
		displayMaterial?: string;
	},
): Promise<{ presets: AdminTemplateBundle["presets"] }> {
	return json(
		`/api/admin/templates/${encodeURIComponent(templateId)}/presets`,
		{
			method: "POST",
			body: JSON.stringify(body),
		},
	);
}

export function listAdminSchemas(): Promise<{
	schemas: ParameterSchemaRecord[];
}> {
	return json("/api/admin/schemas");
}

export function listAdminProductTypes(): Promise<
	import("../../shared/product-types").ProductTypesApiPayload
> {
	return json("/api/admin/product-types");
}

export function patchAdminProductType(
	materialType: import("../../shared/catalog").MaterialType,
	body: import("../../shared/product-types").ProductTypeEditableBody,
): Promise<{ productType: import("../../shared/product-types").ProductTypeApiRecord }> {
	return json(`/api/admin/product-types/${encodeURIComponent(materialType)}`, {
		method: "PATCH",
		body: JSON.stringify(body),
	});
}

export function resetAdminProductTypeFromCode(
	materialType: import("../../shared/catalog").MaterialType,
): Promise<{ productType: import("../../shared/product-types").ProductTypeSpec }> {
	return json(
		`/api/admin/product-types/${encodeURIComponent(materialType)}/reset-from-code`,
		{ method: "POST", body: "{}" },
	);
}

export async function uploadAdminPresetParamImage(
	materialType: import("../../shared/catalog").MaterialType,
	paramKey: string,
	value: string,
	file: File,
): Promise<{ productType: import("../../shared/product-types").ProductTypeApiRecord }> {
	const token = getAdminToken();
	const form = new FormData();
	form.append("file", file);
	form.append("paramKey", paramKey);
	form.append("value", value);
	const res = await fetch(
		`/api/admin/product-types/${encodeURIComponent(materialType)}/preset-images`,
		{
			method: "POST",
			headers: token ? { "X-Admin-Token": token } : {},
			body: form,
		},
	);
	if (!res.ok) {
		const body = (await res.json().catch(() => ({}))) as { error?: string };
		throw new Error(body.error ?? `admin_request_failed:${res.status}`);
	}
	return res.json() as Promise<{
		productType: import("../../shared/product-types").ProductTypeApiRecord;
	}>;
}

export function deleteAdminPresetParamImage(
	materialType: import("../../shared/catalog").MaterialType,
	paramKey: string,
	value: string,
): Promise<{ productType: import("../../shared/product-types").ProductTypeApiRecord }> {
	return json(
		`/api/admin/product-types/${encodeURIComponent(materialType)}/preset-images`,
		{
			method: "DELETE",
			body: JSON.stringify({ paramKey, value }),
		},
	);
}

export function listAdminSuites(): Promise<{ suites: StyleSuiteRecord[] }> {
	return json("/api/admin/suites");
}

export function createAdminSuite(body: {
	name: string;
	slug?: string;
	styleTags?: StyleSuiteRecord["styleTags"];
	garmentTypes?: StyleSuiteRecord["garmentTypes"];
	preview?: StyleSuiteRecord["preview"];
	memberTemplateIds?: string[];
	moq?: number;
	referencePriceLabel?: string;
	referencePriceCents?: number;
	status?: "draft" | "published";
}): Promise<{ suite: StyleSuiteRecord }> {
	return json("/api/admin/suites", {
		method: "POST",
		body: JSON.stringify(body),
	});
}

export function updateAdminSuite(
	id: string,
	body: Partial<StyleSuiteRecord>,
): Promise<{ suite: StyleSuiteRecord }> {
	return json(`/api/admin/suites/${encodeURIComponent(id)}`, {
		method: "PATCH",
		body: JSON.stringify(body),
	});
}

export function deleteAdminSuite(id: string): Promise<{ ok: boolean }> {
	return json(`/api/admin/suites/${encodeURIComponent(id)}`, {
		method: "DELETE",
	});
}

export function bootstrapAdminSeed(): Promise<{ ok: boolean }> {
	return json("/api/admin/seed-bootstrap", { method: "POST", body: "{}" });
}

export function listAdminMaterials(): Promise<{
	materials: import("../../shared/materials").MaterialRecord[];
}> {
	return json("/api/admin/materials");
}

export function createAdminMaterial(
	body: import("../../shared/materials").MaterialWritableBody,
): Promise<{ material: import("../../shared/materials").MaterialRecord }> {
	return json("/api/admin/materials", {
		method: "POST",
		body: JSON.stringify(body),
	});
}

export function updateAdminMaterial(
	id: string,
	body: import("../../shared/materials").MaterialWritableBody,
): Promise<{ material: import("../../shared/materials").MaterialRecord }> {
	return json(`/api/admin/materials/${encodeURIComponent(id)}`, {
		method: "PATCH",
		body: JSON.stringify(body),
	});
}

export function deleteAdminMaterial(id: string): Promise<{ ok: boolean }> {
	return json(`/api/admin/materials/${encodeURIComponent(id)}`, {
		method: "DELETE",
	});
}

export async function uploadAdminMaterialImage(
	id: string,
	file: File,
): Promise<{ material: import("../../shared/materials").MaterialRecord }> {
	const form = new FormData();
	form.append("file", file);
	const token = getAdminToken();
	const res = await fetch(
		`/api/admin/materials/${encodeURIComponent(id)}/image`,
		{
			method: "POST",
			headers: token ? { "X-Admin-Token": token } : undefined,
			body: form,
		},
	);
	const body = (await res.json().catch(() => ({}))) as {
		material?: import("../../shared/materials").MaterialRecord;
		error?: string;
	};
	if (!res.ok) {
		throw new Error(body.error ?? `admin_request_failed:${res.status}`);
	}
	return { material: body.material! };
}

export function listAdminRetailGoods(): Promise<{
	goods: import("../../shared/retail-goods").RetailGoodRecord[];
}> {
	return json("/api/admin/retail-goods");
}

export function createAdminRetailGood(
	body: import("../../shared/retail-goods").RetailGoodWritableBody,
): Promise<{ good: import("../../shared/retail-goods").RetailGoodRecord }> {
	return json("/api/admin/retail-goods", {
		method: "POST",
		body: JSON.stringify(body),
	});
}

export function updateAdminRetailGood(
	id: string,
	body: import("../../shared/retail-goods").RetailGoodWritableBody,
): Promise<{ good: import("../../shared/retail-goods").RetailGoodRecord }> {
	return json(`/api/admin/retail-goods/${encodeURIComponent(id)}`, {
		method: "PATCH",
		body: JSON.stringify(body),
	});
}

export function deleteAdminRetailGood(id: string): Promise<{ ok: boolean }> {
	return json(`/api/admin/retail-goods/${encodeURIComponent(id)}`, {
		method: "DELETE",
	});
}

export async function uploadAdminRetailGoodImage(
	id: string,
	file: File,
): Promise<{ good: import("../../shared/retail-goods").RetailGoodRecord }> {
	const form = new FormData();
	form.append("file", file);
	const token = getAdminToken();
	const res = await fetch(
		`/api/admin/retail-goods/${encodeURIComponent(id)}/image`,
		{
			method: "POST",
			headers: token ? { "X-Admin-Token": token } : undefined,
			body: form,
		},
	);
	const body = (await res.json().catch(() => ({}))) as {
		good?: import("../../shared/retail-goods").RetailGoodRecord;
		error?: string;
	};
	if (!res.ok) {
		throw new Error(body.error ?? `admin_request_failed:${res.status}`);
	}
	return { good: body.good! };
}

export function listAdminProjects(limit = 50): Promise<{
	projects: import("../../shared/design").ProjectListEntry[];
}> {
	return json(`/api/admin/projects?limit=${encodeURIComponent(String(limit))}`);
}

export function listAdminRetailOrders(limit = 50): Promise<{
	orders: import("../../shared/retail-goods").RetailOrderRecord[];
}> {
	return json(`/api/admin/retail-orders?limit=${limit}`);
}

export function patchAdminRetailOrder(
	id: string,
	body: { status: import("../../shared/retail-goods").RetailOrderStatus },
): Promise<{ order: import("../../shared/retail-goods").RetailOrderRecord }> {
	return json(`/api/admin/retail-orders/${encodeURIComponent(id)}`, {
		method: "PATCH",
		body: JSON.stringify(body),
	});
}

export function patchAdminTemplatePreset(
	templateId: string,
	presetId: string,
	body: {
		name?: string;
		displaySize?: string;
		displayMaterial?: string;
	},
): Promise<{ presets: AdminTemplateBundle["presets"] }> {
	return json(
		`/api/admin/templates/${encodeURIComponent(templateId)}/presets/${encodeURIComponent(presetId)}`,
		{
			method: "PATCH",
			body: JSON.stringify(body),
		},
	);
}