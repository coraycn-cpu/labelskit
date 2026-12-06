import type { MaterialType } from "../../shared/catalog";
import type { DesignItemParams } from "../../shared/design";
import type {
	AdminTemplateBundle,
	ParameterSchemaRecord,
	PresetKind,
	ProductTemplateRecord,
	PublishCheckResult,
	StyleSuiteRecord,
	TemplateRelationRecord,
} from "../../shared/template-admin";

async function json<T>(
	url: string,
	init?: RequestInit,
): Promise<T> {
	const res = await fetch(url, {
		headers: { "Content-Type": "application/json" },
		...init,
	});
	if (!res.ok) {
		const body = (await res.json().catch(() => ({}))) as { error?: string };
		throw new Error(body.error ?? `admin_request_failed:${res.status}`);
	}
	return res.json() as Promise<T>;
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
}): Promise<{ template: ProductTemplateRecord }> {
	return json("/api/admin/templates", {
		method: "POST",
		body: JSON.stringify(body),
	});
}

export function updateAdminTemplate(
	id: string,
	body: Partial<ProductTemplateRecord>,
): Promise<{ template: ProductTemplateRecord }> {
	return json(`/api/admin/templates/${encodeURIComponent(id)}`, {
		method: "PATCH",
		body: JSON.stringify(body),
	});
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

export function listAdminSuites(): Promise<{ suites: StyleSuiteRecord[] }> {
	return json("/api/admin/suites");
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

export function bootstrapAdminSeed(): Promise<{ ok: boolean }> {
	return json("/api/admin/seed-bootstrap", { method: "POST", body: "{}" });
}