import type { MaterialType } from "../../shared/catalog";
import type { ItemContent } from "../../shared/item-content";
import type {
	CopyProjectBody,
	CreateProjectFromCustomBody,
	CreateProjectFromDetailBody,
	CreateProjectFromSuiteBody,
	CreateProjectFromUploadBody,
	CreateProjectResponse,
	ConfirmUploadBody,
	DesignItemParams,
	ProjectBundleResponse,
	ProjectListResponse,
	RegisterUploadBody,
	SubmitProjectBody,
	SubmitProjectResponse,
} from "../../shared/design";
import type { ProjectQuoteResponse } from "../../shared/quote";
import type { WorkOrderBundle } from "../../shared/work-order";
import { userFacingThrownError } from "../../shared/api-errors";

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
	const res = await fetch(url, init);
	if (!res.ok) {
		const message = await res.text();
		throw new Error(`project_request_failed:${res.status}:${message}`);
	}
	return res.json() as Promise<T>;
}

export function explainProjectError(message: string): string {
	return userFacingThrownError(message);
}

export function listProjects(
	limit = 20,
): Promise<ProjectListResponse> {
	return getJson(`/api/projects?limit=${encodeURIComponent(String(limit))}`);
}

export function createProjectFromDetail(
	body: CreateProjectFromDetailBody,
): Promise<CreateProjectResponse> {
	return getJson("/api/projects/from-detail", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

export function createProjectFromSuite(
	body: CreateProjectFromSuiteBody,
): Promise<CreateProjectResponse> {
	return getJson("/api/projects/from-suite", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

export function createProjectFromCustom(
	body: CreateProjectFromCustomBody,
): Promise<CreateProjectResponse> {
	return getJson("/api/projects/from-custom", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

export function createProjectFromUpload(
	body: CreateProjectFromUploadBody,
): Promise<CreateProjectResponse> {
	return getJson("/api/projects/from-upload", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

export function copyProject(
	projectId: string,
	body?: CopyProjectBody,
): Promise<ProjectBundleResponse> {
	return getJson(
		`/api/projects/${encodeURIComponent(projectId)}/copy`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body ?? {}),
		},
	);
}

export function fetchProjectBundle(
	projectId: string,
): Promise<ProjectBundleResponse> {
	return getJson(`/api/projects/${encodeURIComponent(projectId)}`);
}

export function patchDesignItemContent(
	projectId: string,
	itemId: string,
	content: Partial<ItemContent>,
): Promise<ProjectBundleResponse> {
	return getJson(
		`/api/projects/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}/content`,
		{
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ content }),
		},
	);
}

export function patchDesignItemParams(
	projectId: string,
	itemId: string,
	params: Partial<DesignItemParams>,
): Promise<ProjectBundleResponse> {
	return getJson(
		`/api/projects/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}`,
		{
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ params }),
		},
	);
}

export function registerItemUpload(
	projectId: string,
	itemId: string,
	body: RegisterUploadBody,
): Promise<ProjectBundleResponse> {
	return getJson(
		`/api/projects/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}/upload`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		},
	);
}

export function uploadParamImage(
	projectId: string,
	itemId: string,
	paramKey: string,
	file: File,
): Promise<ProjectBundleResponse> {
	const form = new FormData();
	form.set("file", file);
	return getJson(
		`/api/projects/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}/param-images/${encodeURIComponent(paramKey)}`,
		{
			method: "POST",
			body: form,
		},
	);
}

export function confirmItemUpload(
	projectId: string,
	itemId: string,
	body: ConfirmUploadBody,
): Promise<ProjectBundleResponse> {
	return getJson(
		`/api/projects/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}/upload/confirm`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		},
	);
}

export function addProjectItem(
	projectId: string,
	body: { materialType: MaterialType },
): Promise<ProjectBundleResponse> {
	return getJson(
		`/api/projects/${encodeURIComponent(projectId)}/items`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		},
	);
}

export function fetchProjectQuote(
	projectId: string,
): Promise<ProjectQuoteResponse> {
	return getJson(`/api/projects/${encodeURIComponent(projectId)}/quote`);
}

export function fetchWorkOrders(projectId: string): Promise<WorkOrderBundle> {
	return getJson(
		`/api/projects/${encodeURIComponent(projectId)}/work-orders`,
	);
}

export function submitProject(
	projectId: string,
	body: SubmitProjectBody,
): Promise<SubmitProjectResponse> {
	return getJson(
		`/api/projects/${encodeURIComponent(projectId)}/submit`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		},
	);
}

export async function downloadDesignExport(projectId: string): Promise<void> {
	const res = await fetch(
		`/api/projects/${encodeURIComponent(projectId)}/export`,
	);
	if (!res.ok) {
		const message = await res.text();
		throw new Error(`export_failed:${res.status}:${message}`);
	}
	const blob = await res.blob();
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = `labelskit-${projectId.slice(0, 8)}-design-export.json`;
	a.click();
	URL.revokeObjectURL(url);
}