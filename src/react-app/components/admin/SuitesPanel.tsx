import { useCallback, useEffect, useState } from "react";
import type { StyleSuiteRecord } from "../../../shared/template-admin";
import { listAdminSuites, updateAdminSuite } from "../../lib/admin-api";
import { formatReferencePrice } from "../../lib/catalog-api";

export function SuitesPanel() {
	const [suites, setSuites] = useState<StyleSuiteRecord[]>([]);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [draftName, setDraftName] = useState("");
	const [draftMoq, setDraftMoq] = useState(50);
	const [draftPrice, setDraftPrice] = useState(0);
	const [draftStatus, setDraftStatus] = useState<"draft" | "published">("draft");

	const refresh = useCallback(async () => {
		const res = await listAdminSuites();
		setSuites(res.suites);
		return res.suites;
	}, []);

	useEffect(() => {
		let cancelled = false;
		void refresh()
			.then((list) => {
				if (!cancelled) {
					setLoading(false);
					if (list[0] && !selectedId) selectSuite(list[0]);
				}
			})
			.catch((err: unknown) => {
				if (!cancelled) {
					setError(err instanceof Error ? err.message : "load_failed");
					setLoading(false);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [refresh, selectedId]);

	function selectSuite(s: StyleSuiteRecord) {
		setSelectedId(s.id);
		setDraftName(s.name);
		setDraftMoq(s.moq);
		setDraftPrice(s.referencePriceCents);
		setDraftStatus(s.status === "published" ? "published" : "draft");
		setMessage(null);
	}

	const selected = suites.find((s) => s.id === selectedId) ?? null;

	async function handleSave() {
		if (!selected) return;
		setSaving(true);
		setMessage(null);
		try {
			await updateAdminSuite(selected.id, {
				name: draftName.trim(),
				moq: draftMoq,
				referencePriceCents: draftPrice,
				status: draftStatus,
			});
			await refresh();
			setMessage("已保存套装");
		} catch (err: unknown) {
			setMessage(err instanceof Error ? err.message : "save_failed");
		} finally {
			setSaving(false);
		}
	}

	if (loading) {
		return (
			<p className="border border-dashed border-line bg-paper p-4 text-brown">
				加载套装…
			</p>
		);
	}

	if (error) {
		return (
			<p className="border border-brick/40 bg-paper p-4 text-brick">{error}</p>
		);
	}

	return (
		<div className="space-y-4">
			<p className="text-[length:var(--text-body)] text-brown">
				品牌套装（主唛+码标+洗水标等组合）上架与参考价；成员模板在种子数据中维护，此处可改名称、MOQ、参考价与发布状态。
			</p>
			{message ? (
				<p className="border border-line bg-ai px-3 py-2 text-brown">{message}</p>
			) : null}
			<div className="grid gap-4 lg:grid-cols-[240px_1fr]">
				<aside className="border border-line bg-paper p-3">
					<p className="mb-2 text-[length:var(--text-mark)] text-brown">
						套装列表（{suites.length}）
					</p>
					<ul className="max-h-[28rem] space-y-1 overflow-auto">
						{suites.map((s) => (
							<li key={s.id}>
								<button
									type="button"
									className={
										selectedId === s.id
											? "w-full rounded-[var(--radius-sm)] bg-moss/20 px-2 py-1.5 text-left text-ink"
											: "w-full rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-brown hover:bg-ai"
									}
									onClick={() => selectSuite(s)}
								>
									{s.name}
									<span className="block text-[length:var(--text-mark)]">
										{s.status === "published" ? "已发布" : "草稿"}
									</span>
								</button>
							</li>
						))}
					</ul>
				</aside>
				{selected ? (
					<div className="space-y-3 border border-line bg-paper p-5">
						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">
								名称
							</span>
							<input
								className="mt-1 w-full border border-line px-2 py-1.5"
								value={draftName}
								onChange={(e) => setDraftName(e.target.value)}
							/>
						</label>
						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">
								Slug（只读）
							</span>
							<input
								className="mt-1 w-full border border-line bg-linen/20 px-2 py-1.5 text-brown"
								readOnly
								value={selected.slug}
							/>
						</label>
						<div className="grid gap-3 sm:grid-cols-2">
							<label className="block">
								<span className="text-[length:var(--text-mark)] text-brown">
									MOQ
								</span>
								<input
									type="number"
									className="mt-1 w-full border border-line px-2 py-1.5"
									value={draftMoq}
									onChange={(e) =>
										setDraftMoq(Number(e.target.value) || 1)
									}
								/>
							</label>
							<label className="block">
								<span className="text-[length:var(--text-mark)] text-brown">
									套装参考价（美分）
								</span>
								<input
									type="number"
									className="mt-1 w-full border border-line px-2 py-1.5"
									value={draftPrice}
									onChange={(e) =>
										setDraftPrice(Number(e.target.value) || 0)
									}
								/>
								<span className="text-[length:var(--text-mark)] text-brown">
									≈ {formatReferencePrice(draftPrice)}
								</span>
							</label>
						</div>
						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">
								状态
							</span>
							<select
								className="mt-1 w-full border border-line px-2 py-1.5"
								value={draftStatus}
								onChange={(e) =>
									setDraftStatus(e.target.value as "draft" | "published")
								}
							>
								<option value="draft">草稿</option>
								<option value="published">已发布（样式库可见）</option>
							</select>
						</label>
						<p className="text-[length:var(--text-mark)] text-brown">
							成员模板 ID：{selected.memberTemplateIds.join(" · ") || "—"}
						</p>
						<button
							type="button"
							disabled={saving}
							className="rounded-[var(--radius-sm)] bg-brick px-4 py-2 text-paper disabled:opacity-50"
							onClick={() => void handleSave()}
						>
							{saving ? "保存中…" : "保存套装"}
						</button>
					</div>
				) : (
					<p className="border border-line bg-paper p-6 text-brown">
						选择左侧套装进行编辑。
					</p>
				)}
			</div>
		</div>
	);
}