import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { DesignItemRecord, ProjectBundleResponse } from "../../shared/design";
import { ItemSaveQueue } from "./item-save-queue";
import { ItemSaveConflict, patchDesignItemContent, patchDesignItemParams, uploadParamImage } from "./projects-api";

type ItemEdit = (
	| { itemId: string; field: "params"; value: DesignItemRecord["params"] }
	| { itemId: string; field: "content"; value: DesignItemRecord["content"] }
) & { expectedVersion?: string };

function editKey(itemId: string, field: ItemEdit["field"]): string {
	return `${itemId}:${field}`;
}

function readDrafts(projectId: string, bundle: ProjectBundleResponse): ItemEdit[] {
	try {
		const raw = sessionStorage.getItem(`labelskit:workbench-draft:${projectId}`);
		const drafts: unknown = raw ? JSON.parse(raw) : [];
		return Array.isArray(drafts) ? drafts.filter((entry): entry is ItemEdit =>
			entry && (entry.field === "params" || entry.field === "content") &&
			entry.value && typeof entry.value === "object" &&
			bundle.items.some((item) => item.id === entry.itemId),
		) : [];
	} catch {
		return [];
	}
}

function applyEdit(item: DesignItemRecord, edit: ItemEdit): DesignItemRecord {
	if (edit.field === "params") return { ...item, params: edit.value };
	return {
		...item,
		content: {
			...edit.value,
			paramImages: item.content.paramImages,
			uploadSource: item.content.uploadSource,
		},
	};
}

export function useWorkbenchProject(projectId: string, initialBundle: ProjectBundleResponse) {
	const [drafts] = useState(() => readDrafts(projectId, initialBundle));
	const [bundle, setBundle] = useState(() => ({
		...initialBundle,
		items: initialBundle.items.map((item) => drafts
			.filter((draft) => draft.itemId === item.id)
			.reduce(applyEdit, item)),
	}));
	const bundleRef = useRef(bundle);
	const [versions] = useState(() => {
		const base = new Map<string, string>();
		for (const item of initialBundle.items) {
			for (const field of ["content", "params"] as const) {
				const version = item.saveVersions?.[field];
				if (version) base.set(editKey(item.id, field), version);
			}
		}
		for (const draft of drafts) {
			if (draft.expectedVersion) base.set(editKey(draft.itemId, draft.field), draft.expectedVersion);
		}
		return base;
	});
	const [conflicts] = useState(() => new Map<string, string>());
	const [queue] = useState(() => new ItemSaveQueue<ItemEdit>(
		async (edit) => {
			const key = editKey(edit.itemId, edit.field);
			const expected = versions.get(key) ?? edit.expectedVersion;
			try {
				let version: string | undefined;
				if (edit.field === "params") {
					const { quantity, leadTimeDaysMin, leadTimeDaysMax, paramConfirmations } = edit.value;
					version = await patchDesignItemParams(projectId, edit.itemId, {
						quantity, leadTimeDaysMin, leadTimeDaysMax, paramConfirmations,
					}, expected);
				} else {
					const content = { ...edit.value };
					delete content.paramImages;
					delete content.uploadSource;
					version = await patchDesignItemContent(projectId, edit.itemId, content, expected);
				}
				if (version) versions.set(key, version);
				conflicts.delete(key);
			} catch (error) {
				if (error instanceof ItemSaveConflict) conflicts.set(key, error.currentVersion);
				throw error;
			}
		},
		(values) => {
			try {
				const key = `labelskit:workbench-draft:${projectId}`;
				if (values.length) sessionStorage.setItem(key, JSON.stringify(values.map((value) => ({
					...value,
					expectedVersion: versions.get(editKey(value.itemId, value.field)) ?? value.expectedVersion,
				}))));
				else sessionStorage.removeItem(key);
			} catch {
				/* In restricted browsers the active workspace still keeps the drafts in memory. */
			}
		},
	));
	useSyncExternalStore(queue.subscribe, queue.getVersion);

	useEffect(() => {
		for (const edit of drafts) queue.enqueue(editKey(edit.itemId, edit.field), edit);
		const onBeforeUnload = (event: BeforeUnloadEvent) => {
			if (queue.status() !== "saved") event.preventDefault();
		};
		window.addEventListener("beforeunload", onBeforeUnload);
		return () => {
			window.removeEventListener("beforeunload", onBeforeUnload);
			queue.flushPending();
		};
	}, [drafts, queue]);

	const update = useCallback((updateBundle: (current: ProjectBundleResponse) => ProjectBundleResponse) => {
		const next = updateBundle(bundleRef.current);
		bundleRef.current = next;
		setBundle(next);
	}, []);

	const edit = useCallback((next: ItemEdit) => {
		update((current) => ({
			...current,
			items: current.items.map((item) => item.id === next.itemId ? applyEdit(item, next) : item),
		}));
		const key = editKey(next.itemId, next.field);
		const version = bundleRef.current.items.find((item) => item.id === next.itemId)?.saveVersions?.[next.field];
		queue.enqueue(key, { ...next, expectedVersion: versions.get(key) ?? version });
	}, [queue, update, versions]);

	async function upload(itemId: string, paramKey: string, file: File) {
		await queue.runExclusive(editKey(itemId, "content"), async () => {
			const response = await uploadParamImage(projectId, itemId, paramKey, file);
			const saved = response.items.find((item) => item.id === itemId);
			const key = editKey(itemId, "content");
			const version = saved?.saveVersions?.content;
			if (version && !conflicts.has(key)) versions.set(key, version);
			const uploaded = saved?.content.paramImages;
			update((current) => ({
				...current,
				items: current.items.map((item) => item.id === itemId
					? { ...item, content: { ...item.content, paramImages: uploaded } }
					: item),
			}));
		});
	}

	function retry() {
		for (const [key, version] of conflicts) versions.set(key, version);
		queue.retry();
	}

	const discardItem = useCallback(
		(itemId: string) => {
			for (const field of ["params", "content"] as const) {
				const key = editKey(itemId, field);
				queue.discard(key);
				versions.delete(key);
				conflicts.delete(key);
			}
		},
		[conflicts, queue, versions],
	);

	return {
		bundle,
		bundleRef,
		update,
		edit,
		upload,
		queue,
		editKey,
		retry,
		discardItem,
		hasConflict: conflicts.size > 0,
	};
}
