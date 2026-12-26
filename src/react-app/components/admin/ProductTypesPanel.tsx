import { useCallback, useEffect, useRef, useState } from "react";
import type { MaterialType } from "../../../shared/catalog";
import type {
	ProductParamSpec,
	ProductTypeApiRecord,
	ProductTypeEditableBody,
} from "../../../shared/product-types";
import {
	editableBodyFromSpec,
	PARAM_IMAGE_RULE_LABELS,
	type ParamImageRule,
} from "../../../shared/product-types";
import {
	explainAdminError,
	listAdminProductTypes,
	patchAdminProductType,
	resetAdminProductTypeFromCode,
} from "../../lib/admin-api";
import { ProductTypePresetImages } from "./ProductTypePresetImages";

export function ProductTypesPanel({
	onDirtyChange,
}: {
	onDirtyChange?: (dirty: boolean) => void;
}) {
	const [types, setTypes] = useState<ProductTypeApiRecord[]>([]);
	const [selected, setSelected] = useState<MaterialType>("double_end_main_label");
	const [draft, setDraft] = useState<ProductTypeEditableBody | null>(null);
	const [materialPresetsText, setMaterialPresetsText] = useState("");
	const [savedSnapshot, setSavedSnapshot] = useState("");
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const loadedTypeIdRef = useRef<MaterialType | null>(null);

	const refresh = useCallback(async () => {
		const res = await listAdminProductTypes();
		setTypes(res.productTypes);
		return res.productTypes;
	}, []);

	useEffect(() => {
		let cancelled = false;
		void refresh()
			.then(() => {
				if (!cancelled) setLoading(false);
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

	const active = types.find((t) => t.id === selected) ?? types[0];

	function applyLoadedSpec(spec: ProductTypeApiRecord) {
		const nextDraft = editableBodyFromSpec(spec);
		const nextText = nextDraft.materialPresets.join("\n");
		loadedTypeIdRef.current = spec.id;
		setDraft(nextDraft);
		setMaterialPresetsText(nextText);
		setSavedSnapshot(JSON.stringify({ ...nextDraft, materialPresetsText: nextText }));
	}

	useEffect(() => {
		if (!active) return;
		if (loadedTypeIdRef.current === active.id) return;
		applyLoadedSpec(active);
	}, [active]);

	const isDirty = Boolean(
		draft &&
			savedSnapshot &&
			JSON.stringify({ ...draft, materialPresetsText }) !== savedSnapshot,
	);

	useEffect(() => {
		onDirtyChange?.(isDirty);
	}, [isDirty, onDirtyChange]);

	useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

	if (loading) {
		return (
			<p className="border border-dashed border-line bg-paper p-4 text-brown">
				加载产品类型…
			</p>
		);
	}

	if (error) {
		return (
			<p className="border border-brick/40 bg-paper p-4 text-brick">{error}</p>
		);
	}

	async function handleSave() {
		if (!draft || !active) return;
		if (
			draft.dimensionBounds.finishedWidthMm.min >
				draft.dimensionBounds.finishedWidthMm.max ||
			draft.dimensionBounds.finishedHeightMm.min >
				draft.dimensionBounds.finishedHeightMm.max
		) {
			setMessage("尺寸最小值不能大于最大值，请核对后再保存。");
			return;
		}
		const mergedPresets = materialPresetsText
			.split("\n")
			.map((s) => s.trim())
			.filter(Boolean);
		const payload: ProductTypeEditableBody = {
			...draft,
			materialPresets: mergedPresets,
		};
		setSaving(true);
		setMessage(null);
		try {
			await patchAdminProductType(active.id, payload);
			const list = await refresh();
			const next = list.find((t) => t.id === active.id);
			if (next) applyLoadedSpec(next);
			else {
				const nextText = mergedPresets.join("\n");
				setDraft(payload);
				setMaterialPresetsText(nextText);
				setSavedSnapshot(JSON.stringify({ ...payload, materialPresetsText: nextText }));
			}
			setMessage("已保存产品类型定义");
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

	async function handleReset() {
		if (!active) return;
		if (!window.confirm(`将「${active.label}」恢复为代码默认定义？`)) return;
		setSaving(true);
		setMessage(null);
		try {
			await resetAdminProductTypeFromCode(active.id);
			const list = await refresh();
			const next = list.find((t) => t.id === active.id);
			if (next) applyLoadedSpec(next);
			setMessage("已从代码默认恢复");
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

	function patchDraft(partial: Partial<ProductTypeEditableBody>) {
		setDraft((prev) => (prev ? { ...prev, ...partial } : prev));
	}

	function patchParam(index: number, partial: Partial<ProductParamSpec>) {
		setDraft((prev) => {
			if (!prev) return prev;
			const params = prev.params.map((p, i) =>
				i === index ? { ...p, ...partial } : p,
			);
			return { ...prev, params };
		});
	}

	function handleSelectType(nextId: MaterialType) {
		if (nextId === active?.id) return;
		if (
			isDirty &&
			!window.confirm("当前产品类型有未保存的修改，确定放弃修改并切换吗？")
		) {
			return;
		}
		setMessage(null);
		setSelected(nextId);
	}

	return (
		<div className="space-y-4">
			<p className="text-[length:var(--text-body)] text-brown">
				四类缝法只存在于代码，决定折线/车缝线如何绘制，后台不能新建第五种。此处仅维护类型文案与参数说明；可售空白标请在「空白标」菜单新建（类型+材料+尺寸+折位/车缝+案例图合一）。
			</p>
			{message ? (
				<p role="status" className="border border-line bg-ai px-3 py-2 text-brown">{message}</p>
			) : null}
			<div className="grid gap-4 lg:grid-cols-[220px_1fr]">
				<aside className="border border-line bg-paper p-3">
					<p className="mb-2 text-[length:var(--text-mark)] text-brown">
						四类产品
					</p>
					<ul className="space-y-1">
						{types.map((t) => (
							<li key={t.id}>
								<button
									type="button"
									className={
										active?.id === t.id
											? "w-full rounded-[var(--radius-sm)] bg-moss/20 px-2 py-1.5 text-left text-ink"
											: "w-full rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-brown hover:bg-ai"
									}
									onClick={() => handleSelectType(t.id)}
								>
									{t.label}
									<span className="mt-0.5 block text-[length:var(--text-mark)]">
										{t.stats.total} 项 · 画布 {t.stats.canvas} · 表单{" "}
										{t.stats.form}
									</span>
								</button>
							</li>
						))}
					</ul>
				</aside>

				{active && draft ? (
					<div className="space-y-4 border border-line bg-paper p-5">
						<div className="flex flex-wrap items-center gap-2">
							<button
								type="button"
								disabled={saving}
								className="cursor-pointer rounded-[var(--radius-sm)] bg-brick px-3 py-1.5 text-paper disabled:opacity-50"
								onClick={() => void handleSave()}
							>
								保存定义
							</button>
							<button
								type="button"
								disabled={saving}
								className="cursor-pointer rounded-[var(--radius-sm)] border border-line px-3 py-1.5 text-brown disabled:opacity-50"
								onClick={() => void handleReset()}
							>
								恢复代码默认
							</button>
							{isDirty ? (
								<span className="text-[length:var(--text-mark)] text-ochre">
									有未保存修改
								</span>
							) : null}
						</div>
						<div className="grid gap-3 sm:grid-cols-2">
							<label className="block text-[length:var(--text-mark)] text-brown">
								显示名称
								<input
									className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
									value={draft.label}
									onChange={(e) => patchDraft({ label: e.target.value })}
								/>
							</label>
							<label className="block text-[length:var(--text-mark)] text-brown sm:col-span-2">
								类型说明
								<textarea
									className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
									rows={2}
									value={draft.summary}
									onChange={(e) => patchDraft({ summary: e.target.value })}
								/>
							</label>
						</div>
						{active.sewingShape ? (
							<div className="border border-dashed border-line bg-linen/30 p-3 text-[length:var(--text-meta)] text-brown">
								<p className="mb-1 font-medium text-ink">工厂规格形态（代码定义）</p>
								<p>
									折/缝分段：
									{active.sewingShape.segments
										.map((s) => `${s.label}（${s.typicalValues}）`)
										.join("；")}
								</p>
								<p className="mt-1">
									车缝位置档：
									{active.sewingShape.sewPlacementOptions
										.map((o) => o.label)
										.join("、")}
								</p>
								<p className="mt-1">
									示意图/实物参考位：
									{active.sewingShape.diagramSlots.map((s) => s.label).join("、")}
								</p>
							</div>
						) : null}
						<div className="grid gap-2 sm:grid-cols-4 text-[length:var(--text-mark)]">
							<label className="text-brown">
								宽 min
								<input
									type="number"
									className="mt-0.5 w-full border border-line px-2 py-1"
									value={draft.dimensionBounds.finishedWidthMm.min}
									onChange={(e) =>
										patchDraft({
											dimensionBounds: {
												...draft.dimensionBounds,
												finishedWidthMm: {
													...draft.dimensionBounds.finishedWidthMm,
													min: Number(e.target.value) || 1,
												},
											},
										})
									}
								/>
							</label>
							<label className="text-brown">
								宽 max
								<input
									type="number"
									className="mt-0.5 w-full border border-line px-2 py-1"
									value={draft.dimensionBounds.finishedWidthMm.max}
									onChange={(e) =>
										patchDraft({
											dimensionBounds: {
												...draft.dimensionBounds,
												finishedWidthMm: {
													...draft.dimensionBounds.finishedWidthMm,
													max: Number(e.target.value) || 1,
												},
											},
										})
									}
								/>
							</label>
							<label className="text-brown">
								高 min
								<input
									type="number"
									className="mt-0.5 w-full border border-line px-2 py-1"
									value={draft.dimensionBounds.finishedHeightMm.min}
									onChange={(e) =>
										patchDraft({
											dimensionBounds: {
												...draft.dimensionBounds,
												finishedHeightMm: {
													...draft.dimensionBounds.finishedHeightMm,
													min: Number(e.target.value) || 1,
												},
											},
										})
									}
								/>
							</label>
							<label className="text-brown">
								高 max
								<input
									type="number"
									className="mt-0.5 w-full border border-line px-2 py-1"
									value={draft.dimensionBounds.finishedHeightMm.max}
									onChange={(e) =>
										patchDraft({
											dimensionBounds: {
												...draft.dimensionBounds,
												finishedHeightMm: {
													...draft.dimensionBounds.finishedHeightMm,
													max: Number(e.target.value) || 1,
												},
											},
										})
									}
								/>
							</label>
						</div>
						<label className="block text-[length:var(--text-mark)] text-brown">
							画布材质预设（每行一项）
							<textarea
								data-product-type-presets-textarea=""
								className="mt-0.5 w-full border border-line bg-paper px-2 py-1 font-mono text-sm text-ink"
								rows={4}
								value={materialPresetsText}
								onChange={(e) => setMaterialPresetsText(e.target.value)}
							/>
						</label>
						<div>
							<h3 className="font-display text-base text-ink">预设参考图</h3>
							<div className="mt-2">
								<ProductTypePresetImages
									materialType={active.id}
									draft={draft}
									onDraftImagesChange={(presetParamImages) => {
										patchDraft({ presetParamImages });
										setSavedSnapshot((prev) => {
											if (!prev) return prev;
											try {
												const parsed = JSON.parse(prev) as Record<string, unknown>;
												return JSON.stringify({ ...parsed, presetParamImages });
											} catch {
												return prev;
											}
										});
										void refresh();
									}}
								/>
							</div>
						</div>
						<div>
							<h3 className="font-display text-base text-ink">
								参数定义（{draft.params.length}）
							</h3>
							<div className="mt-2 max-h-[24rem] overflow-auto border border-line">
								<table className="w-full text-left text-[length:var(--text-mark)]">
									<thead className="sticky top-0 bg-linen text-brown">
										<tr>
											<th className="px-2 py-1 font-normal">键</th>
											<th className="px-2 py-1 font-normal">名称</th>
											<th className="px-2 py-1 font-normal">常见取值</th>
											<th className="px-2 py-1 font-normal">改法</th>
											<th className="px-2 py-1 font-normal">图片</th>
											<th className="px-2 py-1 font-normal">备注</th>
										</tr>
									</thead>
									<tbody>
										{draft.params.map((p, index) => (
											<tr key={p.key} className="border-t border-line align-top">
												<td className="px-2 py-1 font-mono text-brown">
													{p.key}
												</td>
												<td className="px-2 py-1">
													<input
														className="w-full min-w-[6rem] border border-line px-1 py-0.5"
														value={p.label}
														onChange={(e) =>
															patchParam(index, { label: e.target.value })
														}
													/>
												</td>
												<td className="px-2 py-1">
													<input
														className="w-full min-w-[8rem] border border-line px-1 py-0.5"
														value={p.typicalValues ?? ""}
														onChange={(e) =>
															patchParam(index, {
																typicalValues: e.target.value,
															})
														}
													/>
												</td>
												<td className="px-2 py-1">
													<select
														className="border border-line px-1 py-0.5"
														value={p.editSurface}
														onChange={(e) =>
															patchParam(index, {
																editSurface: e.target
																	.value as ProductParamSpec["editSurface"],
															})
														}
													>
														<option value="canvas">画布上改</option>
														<option value="form">必须表单</option>
													</select>
												</td>
												<td className="px-2 py-1">
													<select
														className="border border-line px-1 py-0.5"
														value={p.imageRule ?? "none"}
														onChange={(e) =>
															patchParam(index, {
																imageRule: e.target
																	.value as ParamImageRule,
															})
														}
													>
														{(Object.keys(
															PARAM_IMAGE_RULE_LABELS,
														) as ParamImageRule[]).map((k) => (
															<option key={k} value={k}>
																{PARAM_IMAGE_RULE_LABELS[k]}
															</option>
														))}
													</select>
												</td>
												<td className="px-2 py-1">
													<input
														className="w-full min-w-[6rem] border border-line px-1 py-0.5"
														value={p.remark ?? ""}
														onChange={(e) =>
															patchParam(index, { remark: e.target.value })
														}
													/>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</div>
					</div>
				) : null}
			</div>
		</div>
	);
}