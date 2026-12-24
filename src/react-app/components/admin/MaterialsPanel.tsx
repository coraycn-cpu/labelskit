import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import {
	PRODUCT_TYPE_IDS,
	PRODUCT_TYPE_LABELS,
	type MaterialType,
} from "../../../shared/catalog";
import {
	materialImageUrl,
	type MaterialColorOption,
	type MaterialRecord,
	type MaterialWritableBody,
} from "../../../shared/materials";
import {
	createAdminMaterial,
	deleteAdminMaterial,
	listAdminMaterials,
	updateAdminMaterial,
	uploadAdminMaterialImage,
} from "../../lib/admin-api";

const emptyDraft = (): MaterialWritableBody => ({
	name: "",
	slug: "",
	composition: "",
	description: "",
	colors: [],
	compatibleProductTypes: [],
	status: "draft",
	imageAssetKey: null,
});

export function MaterialsPanel() {
	const [materials, setMaterials] = useState<MaterialRecord[]>([]);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [draft, setDraft] = useState<MaterialWritableBody>(emptyDraft());
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [uploadingImage, setUploadingImage] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [creating, setCreating] = useState(false);

	const refresh = useCallback(async () => {
		const res = await listAdminMaterials();
		setMaterials(res.materials);
		return res.materials;
	}, []);

	useEffect(() => {
		let cancelled = false;
		void refresh()
			.then((list) => {
				if (cancelled) return;
				setLoading(false);
				if (list[0] && !selectedId) {
					setSelectedId(list[0].id);
					setDraft({
						name: list[0].name,
						slug: list[0].slug,
						composition: list[0].composition,
						description: list[0].description,
						colors: list[0].colors,
						compatibleProductTypes: list[0].compatibleProductTypes,
						status: list[0].status,
						imageAssetKey: list[0].imageAssetKey,
					});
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

	const selected = materials.find((m) => m.id === selectedId) ?? null;

	function selectMaterial(m: MaterialRecord) {
		setCreating(false);
		setSelectedId(m.id);
		setDraft({
			name: m.name,
			slug: m.slug,
			composition: m.composition,
			description: m.description,
			colors: m.colors,
			compatibleProductTypes: m.compatibleProductTypes,
			status: m.status,
			imageAssetKey: m.imageAssetKey,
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
				const { material } = await createAdminMaterial(draft);
				await refresh();
				selectMaterial(material);
				setMessage("已创建材料");
			} else {
				await updateAdminMaterial(selectedId, draft);
				await refresh();
				setMessage("已保存材料");
			}
		} catch (err: unknown) {
			setMessage(err instanceof Error ? err.message : "save_failed");
		} finally {
			setSaving(false);
		}
	}

	async function handleDelete() {
		if (!selectedId || creating) return;
		if (!window.confirm(`删除材料「${draft.name}」？`)) return;
		setSaving(true);
		try {
			await deleteAdminMaterial(selectedId);
			const list = await refresh();
			if (list[0]) selectMaterial(list[0]);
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

	async function handleImageUpload(e: ChangeEvent<HTMLInputElement>) {
		if (!selectedId || creating) return;
		const file = e.target.files?.[0];
		if (!file) return;
		setUploadingImage(true);
		setMessage(null);
		try {
			const { material } = await uploadAdminMaterialImage(selectedId, file);
			setDraft((prev) => ({ ...prev, imageAssetKey: material.imageAssetKey }));
			await refresh();
			setMessage("已上传材料底图");
		} catch (err: unknown) {
			setMessage(err instanceof Error ? err.message : "upload_failed");
		} finally {
			e.target.value = "";
			setUploadingImage(false);
		}
	}

	function toggleType(id: MaterialType) {
		const cur = draft.compatibleProductTypes ?? [];
		const next = cur.includes(id)
			? cur.filter((t) => t !== id)
			: [...cur, id];
		setDraft({ ...draft, compatibleProductTypes: next });
	}

	function patchColor(index: number, partial: Partial<MaterialColorOption>) {
		const colors = [...(draft.colors ?? [])];
		colors[index] = { ...colors[index], ...partial };
		setDraft({ ...draft, colors });
	}

	function addColor() {
		const colors = [
			...(draft.colors ?? []),
			{ id: `c-${Date.now()}`, label: "新颜色", swatch: "#cccccc" },
		];
		setDraft({ ...draft, colors });
	}

	if (loading) {
		return (
			<p className="border border-dashed border-line bg-paper p-4 text-brown">
				加载材料…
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
				材料（材质）主数据：名称、说明、图片；可被多件空白标选用。
			</p>
			{message ? (
				<p className="border border-line bg-ai px-3 py-2 text-brown">{message}</p>
			) : null}
			<div className="grid gap-4 lg:grid-cols-[220px_1fr]">
				<aside className="border border-line bg-paper p-3">
					<div className="mb-2 flex items-center justify-between">
						<p className="text-[length:var(--text-mark)] text-brown">材料列表</p>
						<button
							type="button"
							className="text-[length:var(--text-mark)] text-ink underline"
							onClick={startCreate}
						>
							新建
						</button>
					</div>
					<ul className="space-y-1">
						{materials.map((m) => {
							const thumbUrl = materialImageUrl(m.imageAssetKey);
							return (
								<li key={m.id}>
									<button
										type="button"
										className={
											selected?.id === m.id && !creating
												? "flex w-full items-center gap-2 rounded-[var(--radius-sm)] bg-moss/20 px-2 py-1.5 text-left text-ink"
												: "flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-brown hover:bg-ai"
										}
										onClick={() => selectMaterial(m)}
									>
										{thumbUrl ? (
											<img
												src={thumbUrl}
												alt={m.name}
												className="h-7 w-7 shrink-0 rounded-[var(--radius-sm)] border border-line object-cover"
											/>
										) : (
											<span
												className="h-7 w-7 shrink-0 rounded-[var(--radius-sm)] border border-dashed border-line bg-linen/60"
												aria-hidden
											/>
										)}
										<span className="min-w-0 flex-1 truncate">
											<span className="block truncate">{m.name}</span>
											<span className="mt-0.5 block text-[length:var(--text-mark)]">
												{m.status === "published" ? "已发布" : "草稿"} ·{" "}
												{m.compatibleProductTypes.length} 类
											</span>
										</span>
									</button>
								</li>
							);
						})}
					</ul>
				</aside>
				<div className="space-y-3 border border-line bg-paper p-4">
					<h2 className="font-display text-xl text-ink">
						{creating ? "新建材料" : draft.name || "材料详情"}
					</h2>
					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">名称</span>
						<input
							className="mt-1 w-full border border-line bg-linen/30 px-2 py-1.5 text-ink"
							value={draft.name}
							onChange={(e) => setDraft({ ...draft, name: e.target.value })}
						/>
					</label>
					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">slug</span>
						<input
							className="mt-1 w-full border border-line bg-linen/30 px-2 py-1.5 text-ink"
							value={draft.slug ?? ""}
							onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
						/>
					</label>
					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">成分</span>
						<input
							className="mt-1 w-full border border-line bg-linen/30 px-2 py-1.5 text-ink"
							value={draft.composition ?? ""}
							onChange={(e) =>
								setDraft({ ...draft, composition: e.target.value })
							}
							placeholder="如 100% Polyester"
						/>
					</label>
					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">说明</span>
						<textarea
							className="mt-1 w-full border border-line bg-linen/30 px-2 py-1.5 text-ink"
							rows={2}
							value={draft.description ?? ""}
							onChange={(e) =>
								setDraft({ ...draft, description: e.target.value })
							}
						/>
					</label>
					<div className="space-y-2">
						<span className="block text-[length:var(--text-mark)] text-brown">
							材料底图（前端预览纹理）
						</span>
						<div className="flex flex-wrap items-center gap-3">
							{materialImageUrl(draft.imageAssetKey) ? (
								<img
									src={materialImageUrl(draft.imageAssetKey)}
									alt={draft.name || "材料底图"}
									className="h-20 w-20 rounded-[var(--radius-sm)] border border-line object-cover"
								/>
							) : (
								<div className="flex h-20 w-20 items-center justify-center rounded-[var(--radius-sm)] border border-dashed border-line bg-linen/40 text-[length:var(--text-mark)] text-brown">
									暂无底图
								</div>
							)}
							<div className="space-y-1.5">
								{!creating && selectedId ? (
									<label className="inline-flex cursor-pointer items-center rounded-[var(--radius-sm)] border border-line bg-linen px-3 py-1.5 text-[length:var(--text-meta)] text-ink hover:border-brown">
										<span>{uploadingImage ? "上传中…" : "上传实拍底图"}</span>
										<input
											type="file"
											accept="image/*"
											disabled={uploadingImage || saving}
											onChange={(e) => void handleImageUpload(e)}
											className="hidden"
										/>
									</label>
								) : (
									<p className="text-[length:var(--text-mark)] text-brown/80">
										保存新建材料后可上传实拍底图
									</p>
								)}
								<p className="text-[length:var(--text-mark)] text-brown/75">
									支持静态路径 `/materials/*.jpg` 或 R2 上传 key
								</p>
							</div>
						</div>
						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">
								图片 asset key（R2 / 静态路径，可空）
							</span>
							<input
								className="mt-1 w-full border border-line bg-linen/30 px-2 py-1.5 text-ink"
								value={draft.imageAssetKey ?? ""}
								onChange={(e) =>
									setDraft({
										...draft,
										imageAssetKey: e.target.value.trim() || null,
									})
								}
							/>
						</label>
					</div>
					<div>
						<p className="mb-1 text-[length:var(--text-mark)] text-brown">
							可配套产品类型
						</p>
						<div className="flex flex-wrap gap-2">
							{PRODUCT_TYPE_IDS.map((id) => {
								const on = (draft.compatibleProductTypes ?? []).includes(id);
								return (
									<button
										key={id}
										type="button"
										className={`rounded-[var(--radius-sm)] border px-2 py-1 text-[length:var(--text-meta)] ${
											on
												? "border-brick bg-brick text-paper"
												: "border-line text-brown"
										}`}
										onClick={() => toggleType(id)}
									>
										{PRODUCT_TYPE_LABELS[id]}
									</button>
								);
							})}
						</div>
					</div>
					<div>
						<div className="mb-1 flex items-center justify-between">
							<p className="text-[length:var(--text-mark)] text-brown">
								可选颜色
							</p>
							<button
								type="button"
								className="text-[length:var(--text-mark)] underline"
								onClick={addColor}
							>
								加颜色
							</button>
						</div>
						<ul className="space-y-2">
							{(draft.colors ?? []).map((c, i) => (
								<li key={c.id} className="flex flex-wrap gap-2">
									<input
										className="border border-line px-2 py-1 text-ink"
										value={c.label}
										onChange={(e) =>
											patchColor(i, { label: e.target.value })
										}
										placeholder="名称"
									/>
									<input
										className="w-28 border border-line px-2 py-1 text-ink"
										value={c.swatch ?? ""}
										onChange={(e) =>
											patchColor(i, { swatch: e.target.value })
										}
										placeholder="#hex"
									/>
									<button
										type="button"
										className="text-brick text-[length:var(--text-mark)]"
										onClick={() =>
											setDraft({
												...draft,
												colors: (draft.colors ?? []).filter(
													(_, j) => j !== i,
												),
											})
										}
									>
										删
									</button>
								</li>
							))}
						</ul>
					</div>
					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">状态</span>
						<select
							className="mt-1 w-full border border-line bg-linen/30 px-2 py-1.5 text-ink"
							value={draft.status ?? "draft"}
							onChange={(e) =>
								setDraft({
									...draft,
									status: e.target.value as "draft" | "published",
								})
							}
						>
							<option value="draft">草稿</option>
							<option value="published">已发布</option>
						</select>
					</label>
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
