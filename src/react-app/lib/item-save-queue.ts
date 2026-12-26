/** Debounce each item field separately, and never write an older snapshot after a newer one. */
export class ItemSaveQueue<T> {
	private entries = new Map<string, {
		value: T;
		revision: number;
		state: "pending" | "saving" | "failed";
		timer?: ReturnType<typeof setTimeout>;
	}>();
	private writes = new Map<string, Promise<void>>();
	private exclusive = new Map<string, Promise<unknown>>();
	private listeners = new Set<() => void>();
	private version = 0;

	constructor(
		private readonly write: (value: T) => Promise<void>,
		private readonly notify: (values: T[]) => void,
		private readonly delay = 450,
	) {}

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => { this.listeners.delete(listener); };
	};

	getVersion = (): number => this.version;

	private changed(): void {
		this.version += 1;
		this.notify(this.values());
		for (const listener of this.listeners) listener();
	}

	enqueue(key: string, value: T): void {
		const previous = this.entries.get(key);
		if (previous?.timer !== undefined) clearTimeout(previous.timer);
		const revision = (previous?.revision ?? 0) + 1;
		const state = previous?.state === "saving" ? "saving" : "pending";
		this.entries.set(key, {
			value, revision, state,
			timer: state === "pending"
				? setTimeout(() => void this.flush(key), this.delay)
				: undefined,
		});
		this.changed();
	}

	status(key?: string): "pending" | "saving" | "failed" | "saved" {
		if (key !== undefined) {
			return this.exclusive.has(key) ? "saving" : this.entries.get(key)?.state ?? "saved";
		}
		const states = [...this.entries.values()].map(({ state }) => state);
		if (states.includes("failed")) return "failed";
		if (this.exclusive.size || states.includes("saving")) return "saving";
		if (states.includes("pending")) return "pending";
		return "saved";
	}

	values(): T[] {
		return [...this.entries.values()].map(({ value }) => value);
	}

	/** Keep mutations that also write the same server field out of the autosave race. */
	async runExclusive<R>(key: string, operation: () => Promise<R>): Promise<R> {
		const previous = this.exclusive.get(key) ?? this.writes.get(key);
		const current = Promise.resolve(previous).catch(() => undefined).then(operation);
		this.exclusive.set(key, current);
		this.changed();
		try {
			return await current;
		} finally {
			if (this.exclusive.get(key) === current) {
				this.exclusive.delete(key);
				if (this.entries.get(key)?.state === "pending") void this.flush(key);
				this.changed();
			}
		}
	}

	retry(): void {
		for (const [key, entry] of this.entries) {
			if (entry.state === "failed") void this.flush(key);
		}
	}

	discard(key: string): void {
		const entry = this.entries.get(key);
		if (entry?.timer !== undefined) clearTimeout(entry.timer);
		if (this.entries.delete(key)) {
			this.changed();
		}
	}

	/** Cleanup can flush the latest snapshots after navigating within the SPA. */
	flushPending(): void {
		for (const [key, entry] of this.entries) {
			if (entry.state !== "saving") void this.flush(key);
		}
	}

	private async flush(key: string): Promise<void> {
		const sending = this.entries.get(key);
		if (!sending || sending.state === "saving" || this.exclusive.has(key)) return;
		if (sending.timer !== undefined) clearTimeout(sending.timer);
		sending.state = "saving";
		this.changed();
		const finish = (success: boolean) => {
			this.writes.delete(key);
			const latest = this.entries.get(key);
			if (latest?.revision !== sending.revision) {
				if (latest) {
					latest.state = "pending";
					void this.flush(key);
				}
			} else if (success) {
				this.entries.delete(key);
			} else {
				latest.state = "failed";
			}
			this.changed();
		};
		const write = Promise.resolve().then(() => this.write(sending.value));
		const completion = write.then(() => finish(true), () => finish(false));
		this.writes.set(key, completion);
		await completion;
	}
}
