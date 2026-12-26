import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { STYLE_TONE_OPTIONS } from "../../../shared/canvas-color-swatches";
import {
	GARMENT_TYPE_OPTIONS,
	STYLE_TAG_OPTIONS,
	type GarmentType,
	type StylePreview,
	type StyleTag,
} from "../../../shared/catalog";
import {
	resolveMaterialTextureUrl,
	type MaterialRecord,
} from "../../../shared/materials";
import {
	SUITE_ROLE_LABELS,
	SUITE_ROLE_ORDER,
	suiteRoleFor,
	type SuiteRole,
} from "../../../shared/suite-roles";
import type {
	ProductTemplateRecord,
	StyleSuiteRecord,
} from "../../../shared/template-admin";
import {
	createAdminSuite,
	deleteAdminSuite,
	explainAdminError,
	listAdminMaterials,
	listAdminSuites,
	listAdminTemplates,
	updateAdminSuite,
} from "../../lib/admin-api";
import { formatReferencePrice } from "../../lib/catalog-api";
import { SwatchPreview } from "../SwatchPreview";

interface SuiteDraft {
	name: string;
	slug: string;
	styleTags: StyleTag[];
	garmentTypes: GarmentType[];
	preview: StylePreview;
	memberByRole: Partial<Record<SuiteRole, string>>;
	moq: number;
	referencePriceLabel: string;
	referencePriceCents: number;
	status: "draft" | "published";
}

function emptySuiteDraft(): SuiteDraft {
	return {
		name: "",
		slug: "",
		styleTags: ["minimal"],
		garmentTypes: ["tee"],
		preview: { brandMark: "", subtitle: "", tone: "paper" },
		memberByRole: {},
		moq: 50,
		referencePriceLabel: "套装参考价",
		referencePriceCents: 0,
		status: "draft",
	};
}

function draftFromSuite(
	suite: StyleSuiteRecord,
	templates: readonly ProductTemplateRecord[],
): SuiteDraft {
	const memberByRole: Partial<Record<SuiteRole, string>> = {};
	for (const id of suite.memberTemplateIds) {
		const tpl = templates.find((t) => t.id === id);
		if (!tpl) continue;
		const role = suiteRoleFor(tpl.materialType);
		if (!memberByRole[role]) memberByRole[role] = tpl.id;
	}
	return {
		name: suite.name,
		slug: suite.slug,
		styleTags: suite.styleTags.length ? suite.styleTags : ["minimal"],
		garmentTypes: suite.garmentTypes.length ? suite.garmentTypes : ["tee"],
		preview: {
			brandMark: suite.preview?.brandMark || suite.name,
			subtitle: suite.preview?.subtitle ?? "",
			tone: suite.preview?.tone ?? "paper",
		},
		memberByRole,
		moq: suite.moq,
		referencePriceLabel: suite.referencePriceLabel || "套装参考价",
		referencePriceCents: suite.referencePriceCents,
		status: suite.status === "published" ? "published" : "draft",
	};
}

export function SuitesPanel({
	onDirtyChange,
}: {
	onDirtyChange?: (dirty: boolean) => void;
}) {
	const [suites, setSuites] = useState<StyleSuiteRecord[]>([]);
	const [templates, setTemplates] = useState<ProductTemplateRecord[]>([]);
	const [materials, setMaterials] = useState<MaterialRecord[]>([]);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [creating, setCreating] = useState(false);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [draft, setDraft] = useState<SuiteDraft>(emptySuiteDraft());
	const [savedSnapshot, setSavedSnapshot] = useState(() =>
		JSON.stringify(emptySuiteDraft()),
	);
	const initializedRef = useRef(false);

	const refresh = useCallback(async () => {
		const [suiteRes, tplRes, matRes] = await Promise.all([
			listAdminSuites(),
			listAdminTemplates(),
			listAdminMaterials(),
		]);
		setSuites(suiteRes.suites);
		setTemplates(tplRes.templates);
		setMaterials(matRes.materials);
		return { suites: suiteRes.suites, templates: tplRes.templates };
	}, []);

	useEffect(() => {
		let cancelled = false;
		void refresh()
			.then(({ suites: list, templates: tpls }) => {
				if (cancelled) return;
				setLoading(false);
				if (!initializedRef.current) {
					initializedRef.current = true;
					if (list[0]) {
						const next = draftFromSuite(list[0], tpls);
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

	const templatesByRole = useMemo(() => {
		const map: Record<SuiteRole, ProductTemplateRecord[]> = {
			main: [],
			size: [],
			care: [],
		};
		for (const tpl of templates) {
			map[suiteRoleFor(tpl.materialType)].push(tpl);
		}
		return map;
	}, [templates]);

	function applySuite(
		s: StyleSuiteRecord,
		tplList: readonly ProductTemplateRecord[] = templates,
	) {
		const next = draftFromSuite(s, tplList);
		setCreating(false);
		setSelectedId(s.id);
		setDraft(next);
		setSavedSnapshot(JSON.stringify(next));
		setMessage(null);
	}

	function selectSuite(
		s: StyleSuiteRecord,
		tplList: readonly ProductTemplateRecord[] = templates,
	) {
		if (!creating && s.id === selectedId) return;
		if (
			isDirty &&
			!window.confirm("当前套装有未保存的修改，确定放弃修改并切换吗？")
		) {
			return;
		}
		applySuite(s, tplList);
	}

	function startCreate() {
		if (
			isDirty &&
			!window.confirm("当前套装有未保存的修改，确定放弃修改并新建吗？")
		) {
			return;
		}
		const empty = emptySuiteDraft();
		setCreating(true);
		setSelectedId(null);
		setDraft(empty);
		setSavedSnapshot(JSON.stringify(empty));
		setMessage(null);
	}

	const selected = suites.find((s) => s.id === selectedId) ?? null;

	const selectedMemberIds = SUITE_ROLE_ORDER.map(
		(role) => draft.memberByRole[role] ?? "",
	).filter(Boolean);

	const selectedMainTemplate = templates.find(
		(t) => t.id === draft.memberByRole.main,
	);
	const selectedCareTemplate = templates.find(
		(t) => t.id === draft.memberByRole.care,
	);
	const draftMemberNames = selectedMemberIds
		.map((id) => templates.find((t) => t.id === id))
		.filter((t): t is ProductTemplateRecord => Boolean(t && t.status !== "published"))
		.map((t) => t.name);

	async function handleSave() {
		setSaving(true);
		setMessage(null);
		try {
			const payload = {
				name: draft.name.trim(),
				slug: draft.slug.trim() || undefined,
				styleTags: draft.styleTags.length ? draft.styleTags : (["minimal"] as StyleTag[]),
				garmentTypes: draft.garmentTypes.length
					? draft.garmentTypes
					: (["tee"] as GarmentType[]),
				preview: {
					brandMark: draft.preview.brandMark.trim() || draft.name.trim() || "SET",
					subtitle: draft.preview.subtitle?.trim() || undefined,
					tone: draft.preview.tone,
				},
				memberTemplateIds: selectedMemberIds,
				moq: Math.max(1, draft.moq),
				referencePriceLabel: draft.referencePriceLabel.trim() || "套装参考价",
				referencePriceCents: Math.max(0, draft.referencePriceCents),
				status: draft.status,
			};
			if (creating || !selected) {
				const { suite } = await createAdminSuite(payload);
				const next = await refresh();
				applySuite(suite, next.templates);
				setMessage("已创建品牌套装");
			} else {
				const { suite } = await updateAdminSuite(selected.id, payload);
				const next = await refresh();
				applySuite(suite, next.templates);
				setMessage("已保存品牌套装");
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
		if (!selected || creating || selected.status === "published") return;
		if (!window.confirm(`删除草稿套装「${selected.name}」？此操作不可恢复。`)) return;
		setSaving(true);
		setMessage(null);
		try {
			await deleteAdminSuite(selected.id);
			const next = await refresh();
			if (next.suites[0]) {
				applySuite(next.suites[0], next.templates);
			} else {
				const empty = emptySuiteDraft();
				setSelectedId(null);
				setDraft(empty);
				setSavedSnapshot(JSON.stringify(empty));
			}
			setMessage("已删除品牌套装");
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

	if (loading) {
		return (
			<p className="border border-dashed border-line bg-paper p-4 text-brown">
				加载品牌套装…
			</p>
		);
	}

	if (error) {
		return (
			<p className="border border-brick/40 bg-paper p-4 text-brick">{error}</p>
		);
	}

	const previewObject: StylePreview = {
		brandMark: draft.preview.brandMark.trim() || draft.name.trim() || "SET",
		subtitle: draft.preview.subtitle?.trim() || undefined,
		tone: draft.preview.tone,
	};

	return (
		<div className="space-y-4">
			<p className="text-[length:var(--text-body)] text-brown">
				品牌套装（主唛 + 码标 + 洗水标组合）：支持新建、配置成员空白标、前台样卡预览与发布。发布后同步显示在首页和样式库。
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
							套装列表（{suites.length}）
						</p>
						<button
							type="button"
							className="cursor-pointer rounded-[var(--radius-sm)] border border-line px-2 py-0.5 text-[length:var(--text-mark)] text-ink hover:border-brick hover:text-brick"
							onClick={startCreate}
						>
							新建套装
						</button>
					</div>
					<ul className="max-h-[34rem] space-y-1 overflow-auto">
						{suites.map((s) => (
							<li key={s.id}>
								<button
									type="button"
									className={
										selectedId === s.id && !creating
											? "w-full rounded-[var(--radius-sm)] bg-moss/20 px-2 py-1.5 text-left text-ink"
											: "w-full rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-brown hover:bg-ai"
									}
									onClick={() => selectSuite(s)}
								>
									<span className="block text-[length:var(--text-body)]">
										{s.name}
									</span>
									<span className="block text-[length:var(--text-mark)]">
										{s.status === "published" ? "已发布" : "草稿"} ·{" "}
										{s.memberTemplateIds.length} 件 ·{" "}
										{formatReferencePrice(s.referencePriceCents)}
									</span>
								</button>
							</li>
						))}
					</ul>
				</aside>
				{selected || creating ? (
					<div className="space-y-4 border border-line bg-paper p-5">
						<div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
							<h2 className="font-display text-xl text-ink">
								{creating ? "新建品牌套装" : draft.name || "套装详情"}
							</h2>
							{!creating && selected?.status === "published" ? (
								<Link
									to={`/products/${encodeURIComponent(selected.slug)}?kind=suite`}
									target="_blank"
									rel="noreferrer"
									className="rounded-[var(--radius-sm)] border border-line px-2.5 py-1 text-[length:var(--text-mark)] text-ink no-underline hover:border-brick hover:text-brick"
								>
									在前端查看 ↗
								</Link>
							) : null}
						</div>

						<div className="rounded-[var(--radius-sm)] border border-line bg-linen/25 p-3">
							<p className="mb-2 text-[length:var(--text-mark)] text-brown">
								实时预览（与首页 / 样式库卡片一致）
							</p>
							<div className="mx-auto max-w-sm overflow-hidden rounded-[var(--radius-sm)] border border-line bg-paper">
								<SwatchPreview
									preview={previewObject}
									kind="suite"
									badge="品牌套装"
									materialTextureUrl={resolveMaterialTextureUrl(materials, {
										materialId: selectedMainTemplate?.materialId ?? "mat-damask-woven",
										materialName: selectedMainTemplate?.defaultMaterial ?? "织唛",
									})}
									secondaryTextureUrl={resolveMaterialTextureUrl(materials, {
										materialId: selectedCareTemplate?.materialId ?? "mat-satin-label",
										materialName: selectedCareTemplate?.defaultMaterial ?? "缎面标签",
									})}
								/>
							</div>
						</div>

						<div className="grid gap-3 sm:grid-cols-2">
							<label className="block">
								<span className="text-[length:var(--text-mark)] text-brown">
									套装名称
								</span>
								<input
									className="mt-1 w-full border border-line bg-paper px-2 py-1.5 text-ink"
									value={draft.name}
									onChange={(e) => setDraft({ ...draft, name: e.target.value })}
									placeholder="如 极简有机棉三件套"
								/>
							</label>
							<label className="block">
								<span className="text-[length:var(--text-mark)] text-brown">
									Slug（留空自动生成）
								</span>
								<input
									className="mt-1 w-full border border-line bg-paper px-2 py-1.5 text-ink"
									value={draft.slug}
									onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
									placeholder="如 organic-minimal-set"
								/>
							</label>
							<label className="block">
								<span className="text-[length:var(--text-mark)] text-brown">
									预览品牌字
								</span>
								<input
									className="mt-1 w-full border border-line bg-paper px-2 py-1.5 text-ink"
									value={draft.preview.brandMark}
									onChange={(e) =>
										setDraft({
											...draft,
											preview: { ...draft.preview, brandMark: e.target.value },
										})
									}
									placeholder="如 SET"
								/>
							</label>
							<label className="block">
								<span className="text-[length:var(--text-mark)] text-brown">
									预览副标
								</span>
								<input
									className="mt-1 w-full border border-line bg-paper px-2 py-1.5 text-ink"
									value={draft.preview.subtitle ?? ""}
									onChange={(e) =>
										setDraft({
											...draft,
											preview: { ...draft.preview, subtitle: e.target.value },
										})
									}
									placeholder="如 MAIN+SIZE+CARE"
								/>
							</label>
						</div>

						<div>
							<p className="mb-1.5 text-[length:var(--text-mark)] text-brown">
								底色风格
							</p>
							<div className="flex flex-wrap gap-2">
								{STYLE_TONE_OPTIONS.map((opt) => {
									const active = draft.preview.tone === opt.id;
									return (
										<button
											key={opt.id}
											type="button"
											aria-pressed={active}
											onClick={() =>
												setDraft({
													...draft,
													preview: { ...draft.preview, tone: opt.id },
												})
											}
											className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-1 text-[length:var(--text-mark)] ${
												active
													? "border-brick bg-brick/10 text-ink ring-1 ring-brick"
													: "border-line text-brown hover:border-brown"
											}`}
										>
											<span
												className="h-3.5 w-3.5 rounded-sm border border-line"
												style={{ backgroundColor: opt.baseColor }}
											/>
											{opt.label}
										</button>
									);
								})}
							</div>
						</div>

						<div className="space-y-2 rounded-[var(--radius-sm)] border border-dashed border-line bg-linen/25 p-3">
							<p className="text-[length:var(--text-mark)] text-ochre">
								套装成员空白标（按主唛 / 码标 / 洗水标组合）
							</p>
							<div className="grid gap-3 sm:grid-cols-3">
								{SUITE_ROLE_ORDER.map((role) => (
									<label key={role} className="block text-[length:var(--text-mark)] text-brown">
										{SUITE_ROLE_LABELS[role]}
										<select
											className="mt-1 w-full border border-line bg-paper px-2 py-1.5 text-ink"
											value={draft.memberByRole[role] ?? ""}
											onChange={(e) =>
												setDraft({
													...draft,
													memberByRole: {
														...draft.memberByRole,
														[role]: e.target.value || undefined,
													},
												})
											}
										>
											<option value="">不包含</option>
											{templatesByRole[role].map((tpl) => (
												<option key={tpl.id} value={tpl.id}>
													{tpl.name}（{tpl.defaultSize} ·{" "}
													{tpl.status === "published" ? "已发布" : "草稿"}）
												</option>
											))}
										</select>
									</label>
								))}
							</div>
							{draftMemberNames.length > 0 ? (
								<p className="text-[length:var(--text-mark)] text-brick">
									提示：成员「{draftMemberNames.join("、")}」尚未发布，前端套装详情中暂不展示未发布成员。
								</p>
							) : null}
						</div>

						<fieldset>
							<legend className="text-[length:var(--text-mark)] text-brown">
								风格
							</legend>
							<div className="mt-1 flex flex-wrap gap-1.5">
								{STYLE_TAG_OPTIONS.map((tag) => {
									const active = draft.styleTags.includes(tag.id);
									return (
										<button
											key={tag.id}
											type="button"
											aria-pressed={active}
											className={
												active
													? "cursor-pointer rounded-[var(--radius-sm)] border border-ink bg-ink px-2 py-1 text-[length:var(--text-mark)] text-paper"
													: "cursor-pointer rounded-[var(--radius-sm)] border border-line px-2 py-1 text-[length:var(--text-mark)] text-brown"
											}
											onClick={() => {
												const next = active
													? draft.styleTags.filter((id) => id !== tag.id)
													: [...draft.styleTags, tag.id];
												setDraft({
													...draft,
													styleTags: next.length ? next : [tag.id],
												});
											}}
										>
											{tag.label}
										</button>
									);
								})}
							</div>
						</fieldset>

						<fieldset>
							<legend className="text-[length:var(--text-mark)] text-brown">
								适用服装
							</legend>
							<div className="mt-1 flex flex-wrap gap-1.5">
								{GARMENT_TYPE_OPTIONS.map((garment) => {
									const active = draft.garmentTypes.includes(garment.id);
									return (
										<button
											key={garment.id}
											type="button"
											aria-pressed={active}
											className={
												active
													? "cursor-pointer rounded-[var(--radius-sm)] border border-ink bg-ink px-2 py-1 text-[length:var(--text-mark)] text-paper"
													: "cursor-pointer rounded-[var(--radius-sm)] border border-line px-2 py-1 text-[length:var(--text-mark)] text-brown"
											}
											onClick={() => {
												const next = active
													? draft.garmentTypes.filter((id) => id !== garment.id)
													: [...draft.garmentTypes, garment.id];
												setDraft({
													...draft,
													garmentTypes: next.length ? next : [garment.id],
												});
											}}
										>
											{garment.label}
										</button>
									);
								})}
							</div>
						</fieldset>

						<div className="grid gap-3 sm:grid-cols-3">
							<label className="block">
								<span className="text-[length:var(--text-mark)] text-brown">
									MOQ
								</span>
								<input
									type="number"
									min={1}
									className="mt-1 w-full border border-line px-2 py-1.5"
									value={draft.moq}
									onChange={(e) =>
										setDraft({ ...draft, moq: Number(e.target.value) || 1 })
									}
								/>
							</label>
							<label className="block">
								<span className="text-[length:var(--text-mark)] text-brown">
									价格标签
								</span>
								<input
									className="mt-1 w-full border border-line px-2 py-1.5"
									value={draft.referencePriceLabel}
									onChange={(e) =>
										setDraft({ ...draft, referencePriceLabel: e.target.value })
									}
								/>
							</label>
							<label className="block">
								<span className="text-[length:var(--text-mark)] text-brown">
									套装参考价（美分）
								</span>
								<input
									type="number"
									min={0}
									className="mt-1 w-full border border-line px-2 py-1.5"
									value={draft.referencePriceCents}
									onChange={(e) =>
										setDraft({
											...draft,
											referencePriceCents: Number(e.target.value) || 0,
										})
									}
								/>
								<span className="text-[length:var(--text-mark)] text-brown">
									≈ {formatReferencePrice(draft.referencePriceCents)}
								</span>
							</label>
						</div>

						<label className="block">
							<span className="text-[length:var(--text-mark)] text-brown">
								状态
							</span>
							<select
								className="mt-1 w-full border border-line px-2 py-1.5"
								value={draft.status}
								onChange={(e) =>
									setDraft({
										...draft,
										status: e.target.value as "draft" | "published",
									})
								}
							>
								<option value="draft">草稿</option>
								<option value="published">已发布（首页与样式库可见）</option>
							</select>
						</label>

						<div className="flex flex-wrap gap-2 pt-2">
							<button
								type="button"
								disabled={saving}
								className="cursor-pointer rounded-[var(--radius-sm)] bg-brick px-4 py-2 text-paper disabled:opacity-50"
								onClick={() => void handleSave()}
							>
								{saving ? "保存中…" : creating ? "创建套装" : "保存套装"}
							</button>
							{!creating && selected && selected.status !== "published" ? (
								<button
									type="button"
									disabled={saving}
									className="cursor-pointer rounded-[var(--radius-sm)] border border-brick/40 px-4 py-2 text-brick"
									onClick={() => void handleDelete()}
								>
									删除草稿
								</button>
							) : null}
						</div>
					</div>
				) : (
					<p className="border border-line bg-paper p-6 text-brown">
						选择左侧套装进行编辑，或点击「新建套装」。
					</p>
				)}
			</div>
		</div>
	);
}