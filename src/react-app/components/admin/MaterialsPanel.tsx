import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { CANVAS_BASE_COLOR_SWATCHES } from "../../../shared/canvas-color-swatches";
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
	explainAdminError,
	listAdminMaterials,
	updateAdminMaterial,
	uploadAdminMaterialImage,
} from "../../lib/admin-api";

const emptyDraft = (): MaterialWritableBody => ({
	name: "",
	slug: "",
	composition: "",
	description: "",
	colors: [{ id: "natural", label: "本白", swatch: "#f5f2eb" }],
	compatibleProductTypes: [...PRODUCT_TYPE_IDS],
	status: "draft",
	imageAssetKey: null,
});

function draftFromMaterial(m: MaterialRecord): MaterialWritableBody {
	return {
		name: m.name,
		slug: m.slug,
		composition: m.composition,
		description: m.description,
		colors: m.colors,
		compatibleProductTypes: m.compatibleProductTypes,
		status: m.status,
		imageAssetKey: m.imageAssetKey,
	};
}

export function MaterialsPanel({
	onDirtyChange,
}: {
	onDirtyChange?: (dirty: boolean) => void;
}) {
	const [materials, setMaterials] = useState<MaterialRecord[]>([]);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [draft, setDraft] = useState<MaterialWritableBody>(emptyDraft());
	const [savedSnapshot, setSavedSnapshot] = useState(() =>
		JSON.stringify(emptyDraft()),
	);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [uploadingImage, setUploadingImage] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [creating, setCreating] = useState(false);
	const initializedRef = useRef(false);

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
				if (!initializedRef.current) {
					initializedRef.current = true;
					if (list[0]) {
						const next = draftFromMaterial(list[0]);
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

	const selected = materials.find((m) => m.id === selectedId) ?? null;

	function applyMaterial(m: MaterialRecord) {
		const next = draftFromMaterial(m);
		setCreating(false);
		setSelectedId(m.id);
		setDraft(next);
		setSavedSnapshot(JSON.stringify(next));
		setMessage(null);
	}

	function selectMaterial(m: MaterialRecord) {
		if (!creating && m.id === selectedId) return;
		if (
			isDirty &&
			!window.confirm("当前材质有未保存的修改，确定放弃修改并切换吗？")
		) {
			return;
		}
		applyMaterial(m);
	}

	function startCreate() {
		if (
			isDirty &&
			!window.confirm("当前材质有未保存的修改，确定放弃修改并新建吗？")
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
				const { material } = await createAdminMaterial(draft);
				await refresh();
				applyMaterial(material);
				setMessage("已创建材质");
			} else {
				const { material } = await updateAdminMaterial(selectedId, draft);
				await refresh();
				applyMaterial(material);
				setMessage("已保存材质（已同步关联空白标名称）");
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
		if (!window.confirm(`删除材质「${draft.name}」？`)) return;
		setSaving(true);
		setMessage(null);
		try {
			await deleteAdminMaterial(selectedId);
			const list = await refresh();
			if (list[0]) applyMaterial(list[0]);
			else {
				const empty = emptyDraft();
				setSelectedId(null);
				setDraft(empty);
				setSavedSnapshot(JSON.stringify(empty));
			}
			setMessage("已删除材质");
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

	async function handleImageUpload(e: ChangeEvent<HTMLInputElement>) {
		if (!selectedId || creating) return;
		const file = e.target.files?.[0];
		if (!file) return;
		setUploadingImage(true);
		setMessage(null);
		try {
			const { material } = await uploadAdminMaterialImage(selectedId, file);
			setDraft((prev) => ({ ...prev, imageAssetKey: material.imageAssetKey }));
			setSavedSnapshot((prev) => {
				try {
					const parsed = JSON.parse(prev) as MaterialWritableBody;
					return JSON.stringify({ ...parsed, imageAssetKey: material.imageAssetKey });
				} catch {
					return prev;
				}
			});
			await refresh();
			setMessage("已上传材质底图");
		} catch (err: unknown) {
			setMessage(
				explainAdminError(
					err instanceof Error ? err.message : "admin_request_failed",
				),
			);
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

	function addColor(preset?: { label: string; value: string }) {
		const existing = draft.colors ?? [];
		if (
			preset &&
			existing.some(
				(c) => (c.swatch ?? "").toLowerCase() === preset.value.toLowerCase(),
			)
		) {
			return;
		}
		const colors = [
			...existing,
			preset
				? {
						id: `c-${Date.now()}-${existing.length}`,
						label: preset.label,
						swatch: preset.value,
					}
				: { id: `c-${Date.now()}`, label: "新颜色", swatch: "#cccccc" },
		];
		setDraft({ ...draft, colors });
	}

	if (loading) {
		return (
			<p className="border border-dashed border-line bg-paper p-4 text-brown">
				加载材质…
			</p>
		);
	}

	if (error) {
		return (
			<p className="border border-brick/40 bg-paper p-4 text-brick">{error}</p>
		);
	}

	const textureUrl = materialImageUrl(draft.imageAssetKey);

	return (
		<div className="space-y-4">
			<p className="text-[length:var(--text-body)] text-brown">
				材质主数据：名称、纹理底图、可选颜色与适配产品类型。发布后将同步出现在前台样式库筛选、快速配置、画板底色和自定义开单中。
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
							材质列表（{materials.length}）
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
												{m.name}
											</span>
											<span className="mt-0.5 flex items-center gap-1.5 text-[length:var(--text-mark)]">
												<span>
													{m.status === "published" ? "已发布" : "草稿"} ·{" "}
													{m.compatibleProductTypes.length} 类
												</span>
												<span className="flex items-center gap-0.5">
													{m.colors.slice(0, 4).map((c) => (
														<span
															key={c.id}
															title={c.label}
															className="h-2.5 w-2.5 rounded-full border border-line"
															style={{ backgroundColor: c.swatch || "#cccccc" }}
														/>
													))}
												</span>
											</span>
										</span>
									</button>
								</li>
							);
						})}
					</ul>
				</aside>
				<div className="space-y-4 border border-line bg-paper p-5">
					<div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
						<h2 className="font-display text-xl text-ink">
							{creating ? "新建材质" : draft.name || "材质详情"}
						</h2>
						<span
							className={`rounded-[var(--radius-sm)] border px-2 py-0.5 text-[length:var(--text-mark)] ${
								draft.status === "published"
									? "border-moss/50 bg-moss/10 text-moss"
									: "border-line bg-linen/60 text-brown"
							}`}
						>
							{draft.status === "published" ? "已发布 · 前台可见" : "草稿"}
						</span>
					</div>

					<div className="grid gap-3 sm:grid-cols-2">
						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">
								材质名称
							</span>
							<input
								className="mt-1 w-full border border-line bg-linen/30 px-2 py-1.5 text-ink"
								value={draft.name}
								onChange={(e) => setDraft({ ...draft, name: e.target.value })}
								placeholder="如 Damask 缎纹织唛"
							/>
						</label>
						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">
								Slug（唯一标识，留空自动生成）
							</span>
							<input
								className="mt-1 w-full border border-line bg-linen/30 px-2 py-1.5 text-ink"
								value={draft.slug ?? ""}
								onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
								placeholder="如 organic-cotton-tape"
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
								<option value="published">已发布（前台可见）</option>
							</select>
						</label>
					</div>

					<label className="block">
						<span className="text-[length:var(--text-mark)] text-brown">说明</span>
						<textarea
							className="mt-1 w-full border border-line bg-linen/30 px-2 py-1.5 text-ink"
							rows={2}
							value={draft.description ?? ""}
							onChange={(e) =>
								setDraft({ ...draft, description: e.target.value })
							}
							placeholder="手感、适用服装场景等简短说明"
						/>
					</label>

					<div className="space-y-2 rounded-[var(--radius-sm)] border border-line bg-linen/25 p-3">
						<span className="block text-[length:var(--text-mark)] text-brown">
							材质底图（前台样卡、配置器与画板预览纹理）
						</span>
						<div className="flex flex-wrap items-center gap-3">
							{textureUrl ? (
								<img
									src={textureUrl}
									alt={draft.name || "材质底图"}
									className="h-20 w-20 rounded-[var(--radius-sm)] border border-line object-cover"
								/>
							) : (
								<div className="flex h-20 w-20 items-center justify-center rounded-[var(--radius-sm)] border border-dashed border-line bg-linen/40 text-[length:var(--text-mark)] text-brown">
									暂无底图
								</div>
							)}
							<div className="space-y-1.5">
								{!creating && selectedId ? (
									<label className="inline-flex cursor-pointer items-center rounded-[var(--radius-sm)] border border-line bg-paper px-3 py-1.5 text-[length:var(--text-meta)] text-ink hover:border-brown">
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
										保存新建材质后可上传实拍底图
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
								className="mt-1 w-full border border-line bg-paper px-2 py-1.5 text-ink"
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
						<p className="mb-1.5 text-[length:var(--text-mark)] text-brown">
							可配套产品类型（决定该材质出现在哪些标种的配置与筛选中）
						</p>
						<div className="flex flex-wrap gap-2">
							{PRODUCT_TYPE_IDS.map((id) => {
								const on = (draft.compatibleProductTypes ?? []).includes(id);
								return (
									<button
										key={id}
										type="button"
										aria-pressed={on}
										className={`cursor-pointer rounded-[var(--radius-sm)] border px-2.5 py-1 text-[length:var(--text-meta)] ${
											on
												? "border-brick bg-brick text-paper"
												: "border-line text-brown hover:border-brown"
										}`}
										onClick={() => toggleType(id)}
									>
										{PRODUCT_TYPE_LABELS[id]}
									</button>
								);
							})}
						</div>
					</div>

					<div className="space-y-2 rounded-[var(--radius-sm)] border border-line bg-linen/25 p-3">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<p className="text-[length:var(--text-mark)] text-brown">
								可选颜色（同步至快速配置与画板底色色板）
							</p>
							<button
								type="button"
								className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-paper px-2 py-0.5 text-[length:var(--text-mark)] text-ink hover:border-brick hover:text-brick"
								onClick={() => addColor()}
							>
								＋ 加颜色
							</button>
						</div>
						<div className="flex flex-wrap items-center gap-1.5 text-[length:var(--text-mark)]">
							<span className="text-brown/80">快捷添加标准底色：</span>
							{CANVAS_BASE_COLOR_SWATCHES.map((preset) => (
								<button
									key={preset.value}
									type="button"
									onClick={() => addColor(preset)}
									className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-paper px-2 py-0.5 text-brown hover:border-brown hover:text-ink"
								>
									<span
										className="h-2.5 w-2.5 rounded-full border border-line"
										style={{ backgroundColor: preset.value }}
									/>
									{preset.label}
								</button>
							))}
						</div>
						<ul className="space-y-2">
							{(draft.colors ?? []).map((c, i) => (
								<li key={c.id} className="flex flex-wrap items-center gap-2">
									<input
										type="color"
										aria-label={`选择颜色 ${c.label}`}
										className="h-8 w-10 cursor-pointer rounded border border-line bg-paper p-0.5"
										value={
											c.swatch && /^#[0-9a-f]{6}$/i.test(c.swatch)
												? c.swatch
												: "#cccccc"
										}
										onChange={(e) => patchColor(i, { swatch: e.target.value })}
									/>
									<input
										className="border border-line bg-paper px-2 py-1 text-ink"
										value={c.label}
										onChange={(e) =>
											patchColor(i, { label: e.target.value })
										}
										placeholder="颜色名称"
									/>
									<input
										className="w-28 border border-line bg-paper px-2 py-1 font-mono text-ink"
										value={c.swatch ?? ""}
										onChange={(e) =>
											patchColor(i, { swatch: e.target.value })
										}
										placeholder="#hex"
									/>
									<button
										type="button"
										className="cursor-pointer text-[length:var(--text-mark)] text-brick"
										onClick={() =>
											setDraft({
												...draft,
												colors: (draft.colors ?? []).filter(
													(_, j) => j !== i,
												),
											})
										}
									>
										删除
									</button>
								</li>
							))}
						</ul>
						{(draft.colors ?? []).length > 0 ? (
							<div className="border-t border-dashed border-line pt-2">
								<p className="mb-1.5 text-[length:var(--text-mark)] text-brown">
									前端底色 + 纹理叠加预览
								</p>
								<div className="flex flex-wrap gap-2">
									{(draft.colors ?? []).map((c) => {
										const hex =
											c.swatch && /^#[0-9a-f]{6}$/i.test(c.swatch)
												? c.swatch
												: "#f5f2eb";
										return (
											<div
												key={c.id}
												className="relative flex h-12 w-24 items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-line text-[length:var(--text-mark)]"
												style={{ backgroundColor: hex }}
											>
												{textureUrl ? (
													<div
														aria-hidden
														className="pointer-events-none absolute inset-0"
														style={{
															backgroundImage: `url(${textureUrl})`,
															backgroundSize: "cover",
															backgroundPosition: "center",
															mixBlendMode: "multiply",
															opacity: 0.45,
														}}
													/>
												) : null}
												<span className="relative z-10 rounded bg-paper/85 px-1.5 py-0.5 text-ink">
													{c.label}
												</span>
											</div>
										);
									})}
								</div>
							</div>
						) : null}
					</div>

					<div className="flex flex-wrap gap-2 pt-2">
						<button
							type="button"
							disabled={saving}
							className="cursor-pointer rounded-[var(--radius-sm)] bg-brick px-4 py-2 text-paper disabled:opacity-50"
							onClick={() => void handleSave()}
						>
							{saving ? "保存中…" : creating ? "创建材质" : "保存材质"}
						</button>
						{!creating && selectedId ? (
							<button
								type="button"
								disabled={saving}
								className="cursor-pointer rounded-[var(--radius-sm)] border border-brick/40 px-4 py-2 text-brick"
								onClick={() => void handleDelete()}
							>
								删除材质
							</button>
						) : null}
					</div>
				</div>
			</div>
		</div>
	);
}
