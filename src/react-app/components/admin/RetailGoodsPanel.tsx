import { useCallback, useEffect, useRef, useState } from "react";
import {
	RETAIL_GOOD_CATEGORY_LABELS,
	type RetailGoodCategory,
	type RetailGoodRecord,
	type RetailGoodWritableBody,
} from "../../../shared/retail-goods";
import {
	createAdminRetailGood,
	deleteAdminRetailGood,
	listAdminRetailGoods,
	updateAdminRetailGood,
	uploadAdminRetailGoodImage,
} from "../../lib/admin-api";
import { formatReferencePrice } from "../../lib/catalog-api";
import { retailImageUrl } from "../../lib/retail-api";

const emptyDraft = (): RetailGoodWritableBody => ({
	name: "",
	slug: "",
	description: "",
	category: "accessory",
	unitPriceCents: 0,
	moq: 1,
	sortOrder: 0,
	status: "draft",
	imageAssetKey: null,
});

export function RetailGoodsPanel() {
	const [goods, setGoods] = useState<RetailGoodRecord[]>([]);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [draft, setDraft] = useState<RetailGoodWritableBody>(emptyDraft());
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [creating, setCreating] = useState(false);
	const fileRef = useRef<HTMLInputElement>(null);

	const refresh = useCallback(async () => {
		const res = await listAdminRetailGoods();
		setGoods(res.goods);
		return res.goods;
	}, []);

	useEffect(() => {
		let cancelled = false;
		void refresh()
			.then((list) => {
				if (cancelled) return;
				setLoading(false);
				if (list[0] && !selectedId) selectGood(list[0]);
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

	const selected = goods.find((g) => g.id === selectedId) ?? null;
	const previewUrl = retailImageUrl(draft.imageAssetKey);

	function selectGood(g: RetailGoodRecord) {
		setCreating(false);
		setSelectedId(g.id);
		setDraft({
			name: g.name,
			slug: g.slug,
			description: g.description,
			category: g.category,
			unitPriceCents: g.unitPriceCents,
			moq: g.moq,
			sortOrder: g.sortOrder,
			status: g.status,
			imageAssetKey: g.imageAssetKey,
		});
		setMessage(null);
	}

	function startCreate() {
		setCreating(true);
		setSelectedId(null);
		setDraft(emptyDraft());
		setMessage(null);
	}

	async function handleSave() {
		setSaving(true);
		setMessage(null);
		try {
			if (creating || !selectedId) {
				const { good } = await createAdminRetailGood(draft);
				await refresh();
				selectGood(good);
				setMessage("已创建常规商品");
			} else {
				const { good } = await updateAdminRetailGood(selectedId, draft);
				await refresh();
				selectGood(good);
				setMessage("已保存");
			}
		} catch (err: unknown) {
			setMessage(err instanceof Error ? err.message : "save_failed");
		} finally {
			setSaving(false);
		}
	}

	async function handleDelete() {
		if (!selectedId || creating) return;
		if (!window.confirm(`删除「${draft.name}」？`)) return;
		setSaving(true);
		try {
			await deleteAdminRetailGood(selectedId);
			const list = await refresh();
			if (list[0]) selectGood(list[0]);
			else {
				setSelectedId(null);
				setDraft(emptyDraft());
			}
			setMessage("已删除");
		} catch (err: unknown) {
			setMessage(err instanceof Error ? err.message : "delete_failed");
		} finally {
			setSaving(false);
		}
	}

	async function handleUpload(file: File) {
		const id = creating ? null : selectedId;
		if (!id) {
			setMessage("请先保存商品再上传图片");
			return;
		}
		setSaving(true);
		try {
			const { good } = await uploadAdminRetailGoodImage(id, file);
			await refresh();
			selectGood(good);
			setMessage("已上传图片");
		} catch (err: unknown) {
			setMessage(err instanceof Error ? err.message : "upload_failed");
		} finally {
			setSaving(false);
		}
	}

	if (loading) {
		return (
			<p className="border border-dashed border-line bg-paper p-4 text-brown">
				加载常规商品…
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
				常规商品线：小辅料、包装等按标价销售，不走画板与四类缝制产品类型。
			</p>
			{message ? (
				<p className="border border-line bg-ai px-3 py-2 text-brown">{message}</p>
			) : null}
			<div className="grid gap-4 lg:grid-cols-[220px_1fr]">
				<aside className="border border-line bg-paper p-3">
					<div className="mb-2 flex items-center justify-between">
						<p className="text-[length:var(--text-mark)] text-brown">商品</p>
						<button
							type="button"
							className="text-[length:var(--text-mark)] underline"
							onClick={startCreate}
						>
							新建
						</button>
					</div>
					<ul className="space-y-1">
						{goods.map((g) => (
							<li key={g.id}>
								<button
									type="button"
									className={
										selected?.id === g.id && !creating
											? "w-full rounded-[var(--radius-sm)] bg-moss/20 px-2 py-1.5 text-left text-ink"
											: "w-full rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-brown hover:bg-ai"
									}
									onClick={() => selectGood(g)}
								>
									{g.name}
									<span className="mt-0.5 block text-[length:var(--text-mark)]">
										{g.status === "published" ? "已发布" : "草稿"}
									</span>
								</button>
							</li>
						))}
					</ul>
				</aside>
				<div className="space-y-3 border border-line bg-paper p-4">
					<h2 className="font-display text-xl text-ink">
						{creating ? "新建常规商品" : draft.name || "商品详情"}
					</h2>
					{previewUrl ? (
						<img
							src={previewUrl}
							alt=""
							className="max-h-32 border border-line object-contain"
						/>
					) : null}
					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">名称</span>
						<input
							className="mt-1 w-full border border-line px-2 py-1.5"
							value={draft.name}
							onChange={(e) => setDraft({ ...draft, name: e.target.value })}
						/>
					</label>
					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">slug</span>
						<input
							className="mt-1 w-full border border-line px-2 py-1.5"
							value={draft.slug ?? ""}
							onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
						/>
					</label>
					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">
							简短说明
						</span>
						<textarea
							rows={2}
							className="mt-1 w-full border border-line px-2 py-1.5"
							value={draft.description ?? ""}
							onChange={(e) =>
								setDraft({ ...draft, description: e.target.value })
							}
						/>
					</label>
					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">分类</span>
						<select
							className="mt-1 w-full border border-line px-2 py-1.5"
							value={draft.category ?? "accessory"}
							onChange={(e) =>
								setDraft({
									...draft,
									category: e.target.value as RetailGoodCategory,
								})
							}
						>
							{(Object.keys(RETAIL_GOOD_CATEGORY_LABELS) as RetailGoodCategory[]).map(
								(k) => (
									<option key={k} value={k}>
										{RETAIL_GOOD_CATEGORY_LABELS[k]}
									</option>
								),
							)}
						</select>
					</label>
					<div className="grid gap-3 sm:grid-cols-2">
						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">
								单价（美分）
							</span>
							<input
								type="number"
								className="mt-1 w-full border border-line px-2 py-1.5"
								value={draft.unitPriceCents ?? 0}
								onChange={(e) =>
									setDraft({
										...draft,
										unitPriceCents: Number(e.target.value) || 0,
									})
								}
							/>
							<span className="text-[length:var(--text-mark)] text-brown">
								{formatReferencePrice(draft.unitPriceCents ?? 0)}
							</span>
						</label>
						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">MOQ</span>
							<input
								type="number"
								className="mt-1 w-full border border-line px-2 py-1.5"
								value={draft.moq ?? 1}
								onChange={(e) =>
									setDraft({ ...draft, moq: Number(e.target.value) || 1 })
								}
							/>
						</label>
					</div>
					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">排序</span>
						<input
							type="number"
							className="mt-1 w-full border border-line px-2 py-1.5"
							value={draft.sortOrder ?? 0}
							onChange={(e) =>
								setDraft({ ...draft, sortOrder: Number(e.target.value) || 0 })
							}
						/>
					</label>
					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">状态</span>
						<select
							className="mt-1 w-full border border-line px-2 py-1.5"
							value={draft.status ?? "draft"}
							onChange={(e) =>
								setDraft({
									...draft,
									status: e.target.value as "draft" | "published",
								})
							}
						>
							<option value="draft">草稿</option>
							<option value="published">已发布（前台 /goods）</option>
						</select>
					</label>
					<div className="flex flex-wrap items-center gap-2">
						<input
							ref={fileRef}
							type="file"
							accept="image/*"
							className="hidden"
							onChange={(e) => {
								const f = e.target.files?.[0];
								if (f) void handleUpload(f);
								e.target.value = "";
							}}
						/>
						<button
							type="button"
							className="rounded-[var(--radius-sm)] border border-line px-3 py-1.5 text-brown"
							onClick={() => fileRef.current?.click()}
						>
							上传图片
						</button>
						<span className="text-[length:var(--text-mark)] text-brown">
							或填 asset key：
						</span>
						<input
							className="min-w-[12rem] flex-1 border border-line px-2 py-1"
							value={draft.imageAssetKey ?? ""}
							onChange={(e) =>
								setDraft({
									...draft,
									imageAssetKey: e.target.value.trim() || null,
								})
							}
						/>
					</div>
					<div className="flex flex-wrap gap-2 pt-2">
						<button
							type="button"
							disabled={saving}
							className="rounded-[var(--radius-sm)] bg-brick px-4 py-2 text-paper disabled:opacity-50"
							onClick={() => void handleSave()}
						>
							{saving ? "保存中…" : "保存"}
						</button>
						{!creating && selectedId ? (
							<button
								type="button"
								disabled={saving}
								className="rounded-[var(--radius-sm)] border border-brick/40 px-4 py-2 text-brick"
								onClick={() => void handleDelete()}
							>
								删除
							</button>
						) : null}
					</div>
				</div>
			</div>
		</div>
	);
}