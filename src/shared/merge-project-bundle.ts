import type { DesignItemRecord, ProjectBundleResponse } from "./design";

/** The add response is authoritative for its new row, never for existing local drafts. */
export function mergeAddedProjectItem(
	local: ProjectBundleResponse,
	added: DesignItemRecord,
): ProjectBundleResponse {
	if (added.projectId !== local.project.id || local.items.some((item) => item.id === added.id)) return local;
	return { ...local, items: [...local.items, added] };
}