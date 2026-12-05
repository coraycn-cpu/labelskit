import type { MaterialType } from "../../shared/catalog";
import type {
	CreateProjectFromDetailBody,
	CreateProjectResponse,
	ProjectBundleResponse,
} from "../../shared/design";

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