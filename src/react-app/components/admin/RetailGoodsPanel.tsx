import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
	RETAIL_GOOD_CATEGORY_LABELS,
	type RetailGoodCategory,
	type RetailGoodRecord,
	type RetailGoodWritableBody,
} from "../../../shared/retail-goods";
import {
	createAdminRetailGood,
	deleteAdminRetailGood,
	explainAdminError,
	listAdminRetailGoods,
	updateAdminRetailGood,
	uploadAdminRetailGoodImage,
} from "../../lib/admin-api";
import { formatUsdCents } from "../../lib/catalog-api";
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

function draftFromGood(g: RetailGoodRecord): RetailGoodWritableBody {
	return {
		name: g.name,
		slug: g.slug,
		description: g.description,
		category: g.category,
		unitPriceCents: g.unitPriceCents,
		moq: g.moq,
		sortOrder: g.sortOrder,
		status: g.status,
		imageAssetKey: g.imageAssetKey,
	};
}

export function RetailGoodsPanel({
	onDirtyChange,
}: {
	onDirtyChange?: (dirty: boolean) => void;
}) {
	const [goods, setGoods] = useState<RetailGoodRecord[]>([]);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [draft, setDraft] = useState<RetailGoodWritableBody>(emptyDraft());
	const [savedSnapshot, setSavedSnapshot] = useState(() =>
		JSON.stringify(emptyDraft()),
	);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [uploading, setUploading] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [creating, setCreating] = useState(false);
	const fileRef = useRef<HTMLInputElement>(null);
	const initializedRef = useRef(false);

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
				if (!initializedRef.current) {
					initializedRef.current = true;
					if (list[0]) {
						const next = draftFromGood(list[0]);
						setSelectedId(list[0].id);
						setDraft(next);
						setSavedSnapshot(JSON.stringify(next));
					}
				}
			})
			.catch((err: unknown) => {
				if (!cancelled) {
					setError(
						explainAdminError(
							err instanceof Error ? err.message : "admin_request_failed",
						),
					);
					setLoading(false);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [refresh]);

	const isDirty = Boolean(JSON.stringify(draft) !== savedSnapshot);

	useEffect(() => {
		onDirtyChange?.(isDirty);
	}, [isDirty, onDirtyChange]);

	useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

	const selected = goods.find((g) => g.id === selectedId) ?? null;
	const previewUrl = retailImageUrl(draft.imageAssetKey);

	function applyGood(g: RetailGoodRecord) {
		const next = draftFromGood(g);
		setCreating(false);
		setSelectedId(g.id);
		setDraft(next);
		setSavedSnapshot(JSON.stringify(next));
		setMessage(null);
	}

	function selectGood(g: RetailGoodRecord) {
		if (!creating && g.id === selectedId) return;
		if (
			isDirty &&
			!window.confirm("当前商品有未保存的修改，确定放弃修改并切换吗？")
		) {
			return;
		}
		applyGood(g);
	}

	function startCreate() {
		if (
			isDirty &&
			!window.confirm("当前商品有未保存的修改，确定放弃修改并新建吗？")
		) {
			return;
		}
		const empty = emptyDraft();
		setCreating(true);
		setSelectedId(null);
		setDraft(empty);
		setSavedSnapshot(JSON.stringify(empty));
		setMessage(null);
	}

	async function handleSave() {
		setSaving(true);
		setMessage(null);
		try {
			if (creating || !selectedId) {
				const { good } = await createAdminRetailGood(draft);
				await refresh();
				applyGood(good);
				setMessage("已创建常规商品");
			} else {
				const { good } = await updateAdminRetailGood(selectedId, draft);
				await refresh();
				applyGood(good);
				setMessage("已保存常规商品");
			}
		} catch (err: unknown) {
			setMessage(
				explainAdminError(
					err instanceof Error ? err.message : "admin_request_failed",
				),
			);
		} finally {
			setSaving(false);
		}
	}

	async function handleDelete() {
		if (!selectedId || creating) return;
		if (!window.confirm(`删除「${draft.name}」？`)) return;
		setSaving(true);
		setMessage(null);
		try {
			await deleteAdminRetailGood(selectedId);
			const list = await refresh();
			if (list[0]) applyGood(list[0]);
			else {
				const empty = emptyDraft();
				setSelectedId(null);
				setDraft(empty);
				setSavedSnapshot(JSON.stringify(empty));
			}
			setMessage("已删除常规商品");
		} catch (err: unknown) {
			setMessage(
				explainAdminError(
					err instanceof Error ? err.message : "admin_request_failed",
				),
			);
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
		setUploading(true);
		setMessage(null);
		try {
			const { good } = await uploadAdminRetailGoodImage(id, file);
			// Preserve unsaved form edits; only sync the server-assigned imageAssetKey.
			setGoods((prev) => prev.map((row) => (row.id === good.id ? good : row)));
			setDraft((prev) => ({ ...prev, imageAssetKey: good.imageAssetKey }));
			setSavedSnapshot((prev) => {
				try {
					const parsed = JSON.parse(prev) as RetailGoodWritableBody;
					return JSON.stringify({ ...parsed, imageAssetKey: good.imageAssetKey });
				} catch {
					return prev;
				}
			});
			setMessage("已上传图片");
		} catch (err: unknown) {
			setMessage(
				explainAdminError(
					err instanceof Error ? err.message : "admin_request_failed",
				),
			);
		} finally {
			setUploading(false);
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
				常规商品线：小辅料、包装等按标价销售，不走画板与四类缝制产品类型。发布后显示于前台常规商品页（/goods）。
			</p>
			{message ? (
				<p
					role="status"
					className="border border-line bg-ai px-3 py-2 text-[length:var(--text-body)] text-brown"
				>
					{message}
				</p>
			) : null}
			<div className="grid gap-4 lg:grid-cols-[240px_1fr]">
				<aside className="border border-line bg-paper p-3">
					<div className="mb-2 flex items-center justify-between">
						<p className="text-[length:var(--text-mark)] text-brown">
							商品列表（{goods.length}）
						</p>
						<button
							type="button"
							className="cursor-pointer rounded-[var(--radius-sm)] border border-line px-2 py-0.5 text-[length:var(--text-mark)] text-ink hover:border-brick hover:text-brick"
							onClick={startCreate}
						>
							新建
						</button>
					</div>
					<ul className="max-h-[34rem] space-y-1 overflow-auto">
						{goods.map((g) => {
							const thumb = retailImageUrl(g.imageAssetKey);
							return (
								<li key={g.id}>
									<button
										type="button"
										className={
											selected?.id === g.id && !creating
												? "flex w-full items-center gap-2 rounded-[var(--radius-sm)] bg-moss/20 px-2 py-1.5 text-left text-ink"
												: "flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-brown hover:bg-ai"
										}
										onClick={() => selectGood(g)}
									>
										{thumb ? (
											<img
												src={thumb}
												alt={g.name}
												className="h-8 w-8 shrink-0 rounded-[var(--radius-sm)] border border-line object-cover"
											/>
										) : (
											<span
												className="h-8 w-8 shrink-0 rounded-[var(--radius-sm)] border border-dashed border-line bg-linen/60"
												aria-hidden
											/>
										)}
										<span className="min-w-0 flex-1">
											<span className="block truncate text-[length:var(--text-body)]">
												{g.name}
											</span>
											<span className="mt-0.5 block text-[length:var(--text-mark)]">
												{g.status === "published" ? "已发布" : "草稿"} ·{" "}
												{formatUsdCents(g.unitPriceCents)} / 件
											</span>
										</span>
									</button>
								</li>
							);
						})}
					</ul>
				</aside>
				<div className="space-y-3 border border-line bg-paper p-5">
					<div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
						<div className="flex flex-wrap items-center gap-2">
							<h2 className="font-display text-xl text-ink">
								{creating ? "新建常规商品" : draft.name || "商品详情"}
							</h2>
							{isDirty ? (
								<span className="text-[length:var(--text-mark)] text-ochre">
									有未保存修改
								</span>
							) : null}
						</div>
						{!creating && selected?.status === "published" ? (
							<Link
								to={`/goods/${encodeURIComponent(selected.slug)}`}
								target="_blank"
								rel="noreferrer"
								className="rounded-[var(--radius-sm)] border border-line px-2.5 py-1 text-[length:var(--text-mark)] text-ink no-underline hover:border-brick hover:text-brick"
							>
								在前端查看 ↗
							</Link>
						) : null}
					</div>
					{previewUrl ? (
						<img
							src={previewUrl}
							alt=""
							className="max-h-32 border border-line object-contain"
						/>
					) : null}
					<div className="grid gap-3 sm:grid-cols-2">
						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">
								商品名称
							</span>
							<input
								className="mt-1 w-full border border-line px-2 py-1.5"
								value={draft.name}
								onChange={(e) => setDraft({ ...draft, name: e.target.value })}
							/>
						</label>
						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">
								Slug（留空自动生成）
							</span>
							<input
								className="mt-1 w-full border border-line px-2 py-1.5"
								value={draft.slug ?? ""}
								onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
							/>
						</label>
					</div>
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
					<div className="grid gap-3 sm:grid-cols-2">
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
					</div>
					<div className="grid gap-3 sm:grid-cols-3">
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
								≈ {formatUsdCents(draft.unitPriceCents ?? 0)} / 件
							</span>
						</label>
						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">MOQ</span>
							<input
								type="number"
								min={1}
								className="mt-1 w-full border border-line px-2 py-1.5"
								value={draft.moq ?? 1}
								onChange={(e) =>
									setDraft({ ...draft, moq: Number(e.target.value) || 1 })
								}
							/>
						</label>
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
					</div>
					<div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-line bg-linen/25 p-3">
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
							disabled={saving || uploading || creating || !selectedId}
							className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-paper px-3 py-1.5 text-brown hover:border-brown disabled:cursor-not-allowed disabled:opacity-50"
							onClick={() => fileRef.current?.click()}
						>
							{uploading
								? "上传中…"
								: creating || !selectedId
									? "先创建保存后再上传图片"
									: "上传图片"}
						</button>
						<span className="text-[length:var(--text-mark)] text-brown">
							或填 asset key：
						</span>
						<input
							className="min-w-[12rem] flex-1 border border-line bg-paper px-2 py-1"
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
							className="cursor-pointer rounded-[var(--radius-sm)] bg-brick px-4 py-2 text-paper disabled:opacity-50"
							onClick={() => void handleSave()}
						>
							{saving ? "保存中…" : creating ? "创建商品" : "保存商品"}
						</button>
						{!creating && selectedId ? (
							<button
								type="button"
								disabled={saving}
								className="cursor-pointer rounded-[var(--radius-sm)] border border-brick/40 px-4 py-2 text-brick"
								onClick={() => void handleDelete()}
							>
								删除商品
							</button>
						) : null}
					</div>
				</div>
			</div>
		</div>
	);
}