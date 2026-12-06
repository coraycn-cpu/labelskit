import type { MaterialType } from "../../shared/catalog";
import type { ItemContent } from "../../shared/item-content";
import type {
	CreateProjectFromDetailBody,
	CreateProjectResponse,
	DesignItemParams,
	ProjectBundleResponse,
	SubmitProjectBody,
	SubmitProjectResponse,
} from "../../shared/design";
import type { ProjectQuoteResponse } from "../../shared/quote";
import type { WorkOrderBundle } from "../../shared/work-order";

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
	const res = await fetch(url, init);
	if (!res.ok) {
		const message = await res.text();
		throw new Error(`project_request_failed:${res.status}:${message}`);
	}
	return res.json() as Promise<T>;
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