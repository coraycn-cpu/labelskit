import type {
	DesignItemParams,
	DesignItemRecord,
	ProjectBundleResponse,
} from "./design";
import type { ItemContent } from "./item-content";

function itemSnapshotEqual(
	current: DesignItemRecord,
	snapshot: {
		params?: DesignItemParams;
		content?: ItemContent;
	},
): boolean {
	if (snapshot.params !== undefined) {
		if (JSON.stringify(current.params) !== JSON.stringify(snapshot.params)) {
			return false;
		}
	}
	if (snapshot.content !== undefined) {
		if (
			JSON.stringify(current.content) !== JSON.stringify(snapshot.content)
		) {
			return false;
		}
	}
	return true;
}

/**
 * Apply a PATCH response without clobbering edits made while the request was in flight.
 */
export function mergeProjectBundleAfterSave(
	local: ProjectBundleResponse,
	server: ProjectBundleResponse,
	savedItemId: string,
	snapshot: {
		params?: DesignItemParams;
		content?: ItemContent;
	},
): ProjectBundleResponse {
	const localItem = local.items.find((i) => i.id === savedItemId);
	if (!localItem || itemSnapshotEqual(localItem, snapshot)) {
		return server;
	}
	return {
		...server,
		items: server.items.map((item) =>
			item.id === savedItemId ? localItem : item,
		),
	};
}