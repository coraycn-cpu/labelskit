const STORAGE_KEY = "labelskit:my-project-ids";
const MAX_IDS = 50;

export function getMyProjectIds(): string[] {
	if (typeof localStorage === "undefined") return [];
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw) as unknown;
		if (!Array.isArray(parsed)) return [];
		return parsed
			.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
			.slice(0, MAX_IDS);
	} catch {
		return [];
	}
}

export function recordMyProjectId(id: string): void {
	const trimmed = id.trim();
	if (!trimmed || typeof localStorage === "undefined") return;
	try {
		const current = getMyProjectIds().filter((x) => x !== trimmed);
		current.unshift(trimmed);
		localStorage.setItem(STORAGE_KEY, JSON.stringify(current.slice(0, MAX_IDS)));
	} catch {
		/* ignore storage quota / privacy mode failures */
	}
}

export function removeMyProjectId(id: string): void {
	const trimmed = id.trim();
	if (!trimmed || typeof localStorage === "undefined") return;
	try {
		const next = getMyProjectIds().filter((x) => x !== trimmed);
		localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
	} catch {
		/* ignore storage quota / privacy mode failures */
	}
}
