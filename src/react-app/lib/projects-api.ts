import type { ItemContent } from "../../shared/item-content";
import type {
	AddProjectItemBody,
	AddProjectItemResponse,
	CopyProjectBody,
	CreateProjectFromCustomBody,
	CreateProjectFromDetailBody,
	CreateProjectFromSelectionBody,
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
import { recordMyProjectId } from "./my-projects";
import {
	factoryArtworkFilename,
	FACTORY_ARTWORK_WARNINGS,
	FACTORY_ARTWORK_WARNINGS_HEADER,
	type FactoryArtworkWarningCode,
} from "../../shared/factory-artwork-contract";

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

export function listProjects(ids?: string[]): Promise<ProjectListResponse> {
	const clean = Array.from(
		new Set((ids ?? []).map((id) => id.trim()).filter(Boolean)),
	).slice(0, 50);
	if (clean.length === 0) {
		return Promise.resolve({ projects: [] });
	}
	return getJson(`/api/projects?ids=${encodeURIComponent(clean.join(","))}`);
}

function trackProject<T extends { project: { id: string } }>(
	promise: Promise<T>,
): Promise<T> {
	return promise.then((res) => {
		recordMyProjectId(res.project.id);
		return res;
	});
}

export function createProjectFromDetail(
	body: CreateProjectFromDetailBody,
): Promise<CreateProjectResponse> {
	return trackProject(
		getJson("/api/projects/from-detail", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		}),
	);
}

export function createProjectFromSuite(
	body: CreateProjectFromSuiteBody,
): Promise<CreateProjectResponse> {
	return trackProject(
		getJson("/api/projects/from-suite", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		}),
	);
}

export function createProjectFromSelection(
	body: CreateProjectFromSelectionBody,
): Promise<CreateProjectResponse> {
	return trackProject(
		getJson("/api/projects/from-selection", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		}),
	);
}

export function createProjectFromCustom(
	body: CreateProjectFromCustomBody,
): Promise<CreateProjectResponse> {
	return trackProject(
		getJson("/api/projects/from-custom", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		}),
	);
}

export function createProjectFromUpload(
	body: CreateProjectFromUploadBody,
): Promise<CreateProjectResponse> {
	return trackProject(
		getJson("/api/projects/from-upload", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		}),
	);
}

export function copyProject(
	projectId: string,
	body?: CopyProjectBody,
): Promise<ProjectBundleResponse> {
	return trackProject(
		getJson(`/api/projects/${encodeURIComponent(projectId)}/copy`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body ?? {}),
		}),
	);
}

export function fetchProjectBundle(
	projectId: string,
): Promise<ProjectBundleResponse> {
	return trackProject(
		getJson(`/api/projects/${encodeURIComponent(projectId)}`),
	);
}

export class ItemSaveConflict extends Error {
	constructor(readonly currentVersion: string) {
		super("item_save_conflict");
	}
}

async function saveItemSnapshot(url: string, body: object): Promise<string | undefined> {
	const response = await fetch(url, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	const version = response.headers.get("X-LabelsKit-Save-Version") ?? undefined;
	if (response.status === 409 && version) throw new ItemSaveConflict(version);
	if (!response.ok) throw new Error(`project_request_failed:${response.status}:${await response.text()}`);
	return version;
}

export function patchDesignItemContent(
	projectId: string,
	itemId: string,
	content: Partial<ItemContent>,
	expectedVersion?: string,
): Promise<string | undefined> {
	return saveItemSnapshot(
		`/api/projects/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}/content`,
		{ content, expectedVersion },
	);
}

export function patchDesignItemParams(
	projectId: string,
	itemId: string,
	params: Partial<DesignItemParams>,
	expectedVersion?: string,
): Promise<string | undefined> {
	return saveItemSnapshot(
		`/api/projects/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}`,
		{ params, expectedVersion },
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
	body: AddProjectItemBody,
): Promise<AddProjectItemResponse> {
	return getJson(
		`/api/projects/${encodeURIComponent(projectId)}/items`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		},
	);
}

export function deleteProjectItem(
	projectId: string,
	itemId: string,
): Promise<ProjectBundleResponse> {
	return getJson(
		`/api/projects/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}`,
		{
			method: "DELETE",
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

export async function downloadFactoryArtwork(
	projectId: string,
	itemId: string,
): Promise<FactoryArtworkWarningCode[]> {
	const res = await fetch(
		`/api/projects/${encodeURIComponent(projectId)}/items/${encodeURIComponent(itemId)}/artwork.svg`,
	);
	if (!res.ok) {
		const message = await res.text();
		if (res.status === 422) throw new Error("成品尺寸无效，无法导出原尺寸 SVG。");
		if (res.status === 404) throw new Error("未找到要导出的项目或物料。");
		throw new Error(`project_request_failed:${res.status}:${message}`);
	}
	if (!res.headers.get("Content-Type")?.startsWith("image/svg+xml")) {
		throw new Error("服务器未返回 SVG 工厂稿，请重试。");
	}
	const url = URL.createObjectURL(await res.blob());
	const link = document.createElement("a");
	link.href = url;
	link.download = factoryArtworkFilename(projectId, itemId);
	document.body.append(link);
	link.click();
	link.remove();
	window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	return (res.headers.get(FACTORY_ARTWORK_WARNINGS_HEADER) ?? "")
		.split(",")
		.filter((code): code is FactoryArtworkWarningCode =>
			Object.prototype.hasOwnProperty.call(FACTORY_ARTWORK_WARNINGS, code),
		);
}